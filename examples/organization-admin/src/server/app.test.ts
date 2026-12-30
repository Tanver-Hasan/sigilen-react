import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ORGANIZATION_ID_HEADER, ORGANIZATION_PROXY_HEADER } from "@sigilen/auth/server";
import { createApp } from "./app.js";
import { CLIENT_ID, CLIENT_SECRET, createFakeSigilen, ISSUER } from "./fake-sigilen.js";

const ORIGIN = "https://app.example";
const FROM_PAGE = { [ORGANIZATION_PROXY_HEADER]: "1", [ORGANIZATION_ID_HEADER]: "org_acme", "sec-fetch-site": "same-origin" };
/** `end()` revokes without making anybody wait for it. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

async function open(now?: () => number) {
  const sigilen = await createFakeSigilen();
  const logged: Readonly<Record<string, string>>[] = [];
  const app = createApp({
    issuer: ISSUER,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    origin: ORIGIN,
    dpopKey: await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]),
    fetch: sigilen.fetch,
    log: (entry) => logged.push(entry),
    ...(now !== undefined ? { now } : {}),
  });
  /** One browser: keeps its cookie, and everything it was ever sent. */
  let cookie = "";
  const seen: string[] = [];
  const send = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (cookie !== "") headers.set("cookie", cookie);
    const response = await app(new Request(new URL(path, ORIGIN), { ...init, headers }));
    assert.ok(response !== null);
    const set = response.headers.get("set-cookie");
    if (set !== null) cookie = set.split(";")[0] ?? "";
    seen.push(await response.clone().text(), JSON.stringify([...response.headers]));
    return response;
  };
  const signIn = async (path = "/login?organization=acme&return_to=/settings", init?: RequestInit) => {
    const away = await send(path, init);
    const address = away.headers.get("location") ?? "";
    return { away, address: new URL(address), back: await send(sigilen.signIn(address)) };
  };
  return { app, sigilen, logged, send, signIn, seen, cookie: () => cookie, use: (value: string) => (cookie = value) };
}

describe("the organization settings app", () => {
  it("signs in for one organization, reads it through the proxy and shows the browser no token", async () => {
    const { sigilen, send, signIn, seen, logged } = await open();
    const { away, address, back } = await signIn();
    assert.equal(address.searchParams.get("organization"), "acme");
    assert.equal(address.searchParams.get("resource"), `${ISSUER}/org/`);
    assert.match(away.headers.get("set-cookie") ?? "", /^__Host-session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
    assert.equal(back.headers.get("location"), "/settings");
    assert.deepEqual(await (await send("/session")).json(), { signedIn: true, name: "Ada Lovelace", organization: "acme" });
    const members = await send("/api/organization/members", { headers: FROM_PAGE });
    assert.equal(members.status, 200);
    assert.deepEqual(sigilen.calls, ["GET /members"]);
    assert.ok(sigilen.tokens.length >= 3);
    const shown = `${seen.join("\n")}${JSON.stringify(logged)}`;
    for (const secret of [...sigilen.tokens, CLIENT_SECRET]) assert.equal(shown.includes(secret), false);
  });

  it("gives a new session id after the sign-in, and the old one is worth nothing", async () => {
    const { send, signIn, use, cookie } = await open();
    const { away } = await signIn();
    const before = away.headers.get("set-cookie")?.split(";")[0] ?? "";
    assert.notEqual(before, cookie());
    use(before);
    assert.deepEqual(await (await send("/session")).json(), { signedIn: false, name: null, organization: null });
  });

  it("takes the step-up challenge from the answer to a new sign-in", async () => {
    const { sigilen, send, signIn } = await open();
    await signIn();
    sigilen.requireStepUp();
    const refused = await send("/api/organization/domains", {
      method: "POST",
      headers: { ...FROM_PAGE, "content-type": "application/json" },
      body: JSON.stringify({ domain: "acme.example" }),
    });
    assert.equal(refused.status, 401);
    assert.match(refused.headers.get("www-authenticate") ?? "", /insufficient_user_authentication/);
    const { address, back } = await signIn("/login?step_up=1&acr_values=urn:sigilen:aal:2&max_age=300&return_to=/");
    assert.deepEqual(
      ["organization", "prompt", "acr_values", "max_age"].map((name) => address.searchParams.get(name)),
      ["acme", "login", "urn:sigilen:aal:2", "300"],
    );
    assert.equal(back.headers.get("location"), "/");
  });

  it("refuses what another site can send", async () => {
    const { sigilen, send, signIn } = await open();
    await signIn();
    assert.equal((await send("/api/organization/domains", { method: "POST", body: "{}" })).status, 403);
    assert.equal((await send("/logout", { method: "POST" })).status, 403);
    assert.deepEqual(sigilen.calls, []);
    assert.equal((await (await send("/session")).json()).signedIn, true);
  });

  it("comes back to a path of its own only", async () => {
    for (const elsewhere of ["https://evil.example/", "//evil.example", "/\\evil.example"]) {
      const { signIn } = await open();
      const { back } = await signIn(`/login?organization=acme&return_to=${encodeURIComponent(elsewhere)}`);
      assert.equal(back.headers.get("location"), "/");
    }
  });

  it("refuses a callback that this browser did not start, and one that was used", async () => {
    const { sigilen, send, signIn, use, logged } = await open();
    const { address } = await signIn();
    assert.equal((await send(sigilen.signIn(address.href))).status, 400);
    use("");
    assert.equal((await send(sigilen.signIn(address.href))).status, 400);
    assert.equal(JSON.stringify(logged).includes("code-"), false);
  });

  it("ends the session here and at Sigilen", async () => {
    const { send, signIn, cookie, use } = await open();
    await signIn();
    const old = cookie();
    const { url } = await (await send("/logout", { method: "POST", headers: FROM_PAGE })).json();
    assert.ok(url.startsWith(`${ISSUER}/logout?`));
    use(old);
    assert.equal((await send("/api/organization", { headers: FROM_PAGE })).status, 401);
  });

  it("ends a session after its time, and leaves other addresses to the page", async () => {
    let time = Date.now();
    const { app, send, signIn } = await open(() => time);
    await signIn();
    time += 9 * 60 * 60_000;
    assert.equal((await (await send("/session")).json()).signedIn, false);
    assert.equal(await app(new Request(`${ORIGIN}/settings`)), null);
    assert.equal((await send("/login")).status, 400);
  });

  it("a link on another site does not move the person to another organization", async () => {
    const { send, signIn } = await open();
    await signIn();
    for (const site of ["cross-site", "same-site", null]) {
      const refused = await send("/login?organization=other", { headers: site !== null ? { "sec-fetch-site": site } : {} });
      assert.equal(refused.status, 403);
      assert.equal(refused.headers.get("location"), null);
    }
    assert.equal((await (await send("/session")).json()).organization, "acme");
    assert.equal((await send("/login?organization=acme", { headers: { "sec-fetch-site": "cross-site" } })).status, 302);
    await signIn("/login?organization=other", { headers: { "sec-fetch-site": "same-origin" } });
    assert.equal((await (await send("/session")).json()).organization, "other");
  });

  it("refuses a page that still shows the organization of before", async () => {
    const { sigilen, send, signIn } = await open();
    await signIn();
    await signIn("/login?organization=other", { headers: { "sec-fetch-site": "same-origin" } });
    const refused = await send("/api/organization/domains", {
      method: "POST",
      headers: { ...FROM_PAGE, "content-type": "application/json" },
      body: JSON.stringify({ domain: "acme.example" }),
    });
    assert.equal(refused.status, 409);
    assert.equal((await refused.json()).error, "organization_changed");
    assert.deepEqual(sigilen.calls, []);
  });

  it("a step-up is for the organization of the session, whatever the address says", async () => {
    const { send, signIn } = await open();
    assert.equal((await send("/login?step_up=1&organization=acme")).headers.get("location"), "/");
    await signIn();
    const { address } = await signIn("/login?step_up=1&organization=other");
    assert.equal(address.searchParams.get("organization"), "acme");
  });

  it("a sign-in that is not finished changes nothing, and a finished one revokes the session of before", async () => {
    const { sigilen, send, signIn } = await open();
    await signIn();
    const [first] = sigilen.refreshTokens();
    await send("/login?organization=acme");
    await send("/callback?error=access_denied&state=wrong");
    assert.equal((await send("/api/organization/members", { headers: FROM_PAGE })).status, 200);
    assert.deepEqual(sigilen.revoked, []);
    await signIn();
    await settled();
    assert.deepEqual(sigilen.revoked, [first]);
    assert.equal((await send("/api/organization/members", { headers: FROM_PAGE })).status, 200);
  });

  it("revokes the refresh token of a session that has expired", async () => {
    let time = Date.now();
    const { sigilen, send, signIn } = await open(() => time);
    await signIn();
    time += 9 * 60 * 60_000;
    await send("/session");
    await settled();
    assert.deepEqual(sigilen.revoked, sigilen.refreshTokens());
  });
});
