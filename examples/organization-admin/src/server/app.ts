import {
  createOrganizationApiProxy,
  createServerAuthClient,
  isAuthError,
  ORGANIZATION_PROXY_HEADER,
  safeReturnTo,
} from "@sigilen/auth/server";
import { Sessions } from "./sessions.js";

export interface AppOptions {
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret: string;
  /** Where the browser opens the app, for example `https://app.example`. */
  readonly origin: string;
  readonly dpopKey: CryptoKeyPair;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly log?: (entry: Readonly<Record<string, string>>) => void;
}

/**
 * What the page may do. A scope the person's own role does not cover is left out of the token by Sigilen. An administrator
 * who may change other administrators can do so here only when every section is asked for, also one that the page has no part for.
 */
const SECTIONS = ["profile", "members", "roles", "sso", "scim", "domains", "security", "log_streams", "branding", "agents"];
export const SCOPE = [
  "openid profile email offline_access",
  ...SECTIONS.flatMap((section) => [`org:${section}:read`, `org:${section}:manage`]),
  "org:audit:read org:members:support org:approvals:decide",
].join(" ");

const API = "/api/organization";

/** The application's own routes. Null for every other address, which belongs to the page. */
export function createApp({ issuer, clientId, clientSecret, origin, dpopKey, log, now = Date.now, ...rest }: AppOptions) {
  const secure = origin.startsWith("https:");
  const cookieName = secure ? "__Host-session" : "session";
  const cookie = (id: string, maxAge?: number) =>
    `${cookieName}=${id}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}${maxAge !== undefined ? `; Max-Age=${maxAge}` : ""}`;

  const sessions = new Sessions(
    (stores) =>
      createServerAuthClient({
        issuer,
        clientId,
        clientAuthentication: { method: "client_secret_basic", clientSecret },
        redirectUri: `${origin}/callback`,
        dpopKey,
        scope: SCOPE,
        ...stores,
        ...(rest.fetch !== undefined ? { fetch: rest.fetch } : {}),
      }),
    now,
  );

  /** Who is signed in, and for which organization. */
  const signedIn = (request: Request) => {
    const current = sessions.find(sessionId(request, cookieName))?.current ?? null;
    return current?.client.getSnapshot().status === "authenticated" ? current : null;
  };

  const organizationApi = createOrganizationApiProxy({
    issuer,
    basePath: API,
    session: (request) => signedIn(request)?.client ?? null,
    log: ({ event, code }) => log?.({ event: `organization_api_${event}`, code }),
  });

  /**
   * `step_up=1`: a stronger or fresh sign-in for the organization of the session, with the values of the challenge. The
   * page does not name the organization then: what it remembers can be older than the session.
   */
  async function login(request: Request, query: URLSearchParams): Promise<Response> {
    const known = sessionId(request, cookieName);
    const found = sessions.find(known);
    const stepUp = query.has("step_up");
    const signedInFor = found?.current?.organization ?? null;
    if (stepUp && signedInFor === null) return redirect("/");
    const organization = (stepUp ? signedInFor : query.get("organization")) ?? "";
    const acrValues = query.get("acr_values") ?? "";
    const maxAge = query.get("max_age") ?? "";
    if (!/^[\w.-]{1,128}$/.test(organization) || !/^[\w:./ -]{0,200}$/.test(acrValues) || !/^\d{0,6}$/.test(maxAge)) {
      return page("That address is not complete.", 400);
    }
    // A link on another site must not move an administrator to an organization that they did not choose.
    if (signedInFor !== null && signedInFor !== organization && !fromHere(request)) {
      return page("You are signed in to another organization. To change it, sign out in the app first.", 403);
    }
    const current = known !== null && found !== null ? { id: known, session: found } : sessions.start();
    if (current === null) return page("Too many people are signing in. Try again shortly.", 503);
    const url = await sessions.startSignIn(current.session, organization).loginUrl({
      organization,
      appState: safeReturnTo(query.get("return_to") ?? undefined),
      ...(stepUp ? { prompt: "login" as const } : {}),
      ...(acrValues !== "" ? { acrValues } : {}),
      ...(maxAge !== "" ? { maxAge: Number(maxAge) } : {}),
    });
    return redirect(url, cookie(current.id));
  }

  async function callback(request: Request, address: string): Promise<Response> {
    const id = sessionId(request, cookieName);
    const signIn = sessions.find(id)?.pending ?? null;
    if (id === null || signIn === null) return page("This sign-in has expired. Start again.", 400);
    const { appState } = await signIn.client.finishLogin(address);
    return redirect(safeReturnTo(appState), cookie(sessions.finishSignIn(id, signIn)));
  }

  async function logout(request: Request): Promise<Response> {
    // Another site can send this request with the cookie, but not with this header.
    if (request.headers.get(ORGANIZATION_PROXY_HEADER) === null) return json({ error: "invalid_request" }, 403);
    const id = sessionId(request, cookieName);
    const client = sessions.find(id)?.current?.client;
    const url = await client?.logout({ returnTo: `${origin}/` });
    if (id !== null) sessions.end(id);
    return json({ url: url ?? "/" }, 200, { "set-cookie": cookie("", 0) });
  }

  return async (request: Request): Promise<Response | null> => {
    const { pathname, searchParams, search } = new URL(request.url);
    try {
      if (pathname === API || pathname.startsWith(`${API}/`)) return await organizationApi(request);
      if (request.method === "GET" && pathname === "/login") return await login(request, searchParams);
      if (request.method === "GET" && pathname === "/callback") return await callback(request, `${origin}${pathname}${search}`);
      if (request.method === "POST" && pathname === "/logout") return await logout(request);
      if (request.method === "GET" && pathname === "/session") {
        const current = signedIn(request);
        const user = current?.client.getSnapshot().user ?? null;
        return json({ signedIn: user !== null, name: user?.name ?? user?.email ?? null, organization: current?.organization ?? null });
      }
      return null;
    } catch (error) {
      // The code is safe to log. The message, and what came with the callback, are not.
      log?.({ event: "sign_in_failed", code: isAuthError(error) ? error.code : "unknown" });
      return page("The sign-in did not work.", 400);
    }
  };
}

function sessionId(request: Request, name: string): string | null {
  const pair = (request.headers.get("cookie") ?? "").split("; ").find((item) => item.startsWith(`${name}=`));
  return pair?.slice(name.length + 1) ?? null;
}

/** The page itself, or a person who typed the address. A browser too old to say so counts as another site. */
function fromHere(request: Request): boolean {
  return ["same-origin", "none"].includes(request.headers.get("sec-fetch-site") ?? "");
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

function redirect(location: string, setCookie?: string): Response {
  const headers = { location, "cache-control": "no-store", "referrer-policy": "no-referrer" };
  return new Response(null, { status: 302, headers: setCookie !== undefined ? { ...headers, "set-cookie": setCookie } : headers });
}

/** `text` is always one of the sentences above. */
function page(text: string, status: number): Response {
  return new Response(`<!doctype html><html lang="en"><title>Sign-in</title><p>${text}</p><p><a href="/">Back to the app</a></p></html>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'" },
  });
}
