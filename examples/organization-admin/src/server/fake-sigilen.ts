import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { calculateJwkThumbprint, decodeProtectedHeader, exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT } from "jose";

export const ISSUER = "https://acme.sigilen.example";
export const CLIENT_ID = "settings-app";
export const CLIENT_SECRET = "not-a-real-secret";

const DEFAULT_SCOPE = "openid org:profile:read org:profile:manage org:members:read org:domains:read org:domains:manage";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });

const MEMBER = {
  user_id: "user-2",
  username: "bo",
  email: "bo@acme.example",
  status: "active",
  source: "manual",
  joined_at: 1_700_000_000,
  roles: [{ id: "role_1", name: "Editor", slug: "org-editor" }],
};

/** Sigilen as far as this app needs it, for the tests. `tokens` is everything that must never reach the browser. */
export async function createFakeSigilen(scope = DEFAULT_SCOPE) {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), alg: "ES256", kid: "k1", use: "sig" };
  const signIns = new Map<string, { readonly nonce: string; readonly organization: string }>();
  /** The organization of each access token. */
  const organizations = new Map<string, string>();
  const revoked: string[] = [];
  const tokens: string[] = [];
  const calls: string[] = [];
  let stepUp = false;

  const sign = (claims: Record<string, unknown>, typ: string, audience: string) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "ES256", typ, kid: "k1" })
      .setIssuer(ISSUER)
      .setSubject("user-1")
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime("10m")
      .setJti(`jti-${tokens.length}`)
      .sign(privateKey);

  async function proofKey(proof: string | null): Promise<string> {
    assert.ok(proof !== null, "every call carries a DPoP proof");
    const { jwk: key } = decodeProtectedHeader(proof);
    assert.ok(key !== undefined);
    await jwtVerify(proof, await importJWK(key, "ES256"));
    return calculateJwkThumbprint(key);
  }

  async function token(body: URLSearchParams, jkt: string): Promise<Response> {
    const { nonce, organization = "" } = signIns.get(body.get("code") ?? "") ?? {};
    const claims = { client_id: CLIENT_ID, scope, cnf: { jkt }, org_id: `org_${organization}`, org_name: organization };
    const accessToken = await sign(claims, "at+JWT", `${ISSUER}/org/`);
    const atHash = createHash("sha256").update(accessToken).digest().subarray(0, 16).toString("base64url");
    const idToken = await sign({ nonce, at_hash: atHash, name: "Ada Lovelace", auth_time: Math.floor(Date.now() / 1000), acr: "urn:sigilen:aal:2" }, "JWT", CLIENT_ID);
    const refreshToken = `refresh-${tokens.length}-token`;
    organizations.set(accessToken, organization);
    tokens.push(accessToken, idToken, refreshToken);
    return json({ access_token: accessToken, id_token: idToken, refresh_token: refreshToken, token_type: "DPoP", expires_in: 600, scope });
  }

  function organizationApi(method: string, path: string, organization: string): Response {
    calls.push(`${method} ${path}`);
    if (method === "GET" && path === "") {
      return json({ id: `org_${organization}`, name: organization, display_name: organization, contacts: [], access: { profile: "manage", members: "view", domains: "manage" }, full_admin: false });
    }
    if (method === "GET" && path === "/members") return json({ members: [MEMBER], next_cursor: null, unfinished: false, unread: 0 });
    if (method === "GET" && path === "/domains") return json({ domains: [] });
    if (method === "POST" && path === "/domains" && stepUp) {
      return json({ error: "insufficient_user_authentication" }, 401, {
        "www-authenticate": 'DPoP error="insufficient_user_authentication", acr_values="urn:sigilen:aal:2", max_age="300"',
      });
    }
    return json({ error: "not_found", error_description: "Not here." }, 404);
  }

  const fetchImpl: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const headers = new Headers(init.headers);
    assert.equal(url.origin, ISSUER);
    if (url.pathname === "/.well-known/openid-configuration") {
      return json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks.json`,
        end_session_endpoint: `${ISSUER}/logout`,
        revocation_endpoint: `${ISSUER}/revoke`,
        code_challenge_methods_supported: ["S256"],
        dpop_signing_alg_values_supported: ["ES256"],
        authorization_response_iss_parameter_supported: true,
      });
    }
    if (url.pathname === "/jwks.json") return json({ keys: [jwk] });
    if (url.pathname === "/revoke") {
      revoked.push(new URLSearchParams(String(init.body)).get("token") ?? "");
      return new Response(null, { status: 200 });
    }
    const jkt = await proofKey(headers.get("dpop"));
    if (url.pathname === "/token") {
      assert.equal(headers.get("authorization"), `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}`);
      return token(new URLSearchParams(String(init.body)), jkt);
    }
    assert.ok(url.pathname.startsWith("/org/v1"));
    const organization = organizations.get((headers.get("authorization") ?? "").replace(/^DPoP /, ""));
    assert.ok(organization !== undefined);
    return organizationApi(init.method ?? "GET", url.pathname.slice("/org/v1".length), organization);
  };

  return {
    fetch: fetchImpl,
    tokens,
    calls,
    revoked,
    refreshTokens: () => tokens.filter((token) => token.startsWith("refresh-")),
    requireStepUp: () => {
      stepUp = true;
    },
    /** The person signs in: the address the browser is sent back to. */
    signIn(address: string): string {
      const query = new URL(address).searchParams;
      const code = `code-${signIns.size}`;
      signIns.set(code, { nonce: query.get("nonce") ?? "", organization: query.get("organization") ?? "" });
      return `${query.get("redirect_uri")}?${new URLSearchParams({ code, state: query.get("state") ?? "", iss: ISSUER })}`;
    },
  };
}
