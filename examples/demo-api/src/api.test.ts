import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { describe, it, before, after } from "node:test";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK } from "jose";

type SigningKey = Parameters<SignJWT["sign"]>[0];
import { stepUpChallenge } from "@verifyx/auth";
import { createApi, type ApiLogEntry } from "./app.js";

const ISSUER = "https://acme.verifyx.example";
const AUDIENCE = "https://api.harbor-bank.example";
const APP_ORIGIN = "http://localhost:5173";
const NOW = Date.now();

let server: Server;
let base: string;
let jwks: ReturnType<typeof createLocalJWKSet>;
let accessKey: SigningKey;
let accessPublic: JWK;
let dpopKey: SigningKey;
let dpopPublic: JWK;
const logs: ApiLogEntry[] = [];

function listen(s: Server): Promise<void> {
  return new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
}

interface TokenOverrides {
  readonly sub?: string;
  readonly scope?: string;
  readonly acr?: string;
  readonly auth_time?: number;
  readonly cnf?: { readonly jkt: string };
  readonly iss?: string;
  readonly aud?: string;
  readonly exp?: number;
  readonly typ?: string;
  readonly alg?: string;
  readonly key?: SigningKey;
}

async function signToken(overrides: TokenOverrides = {}): Promise<string> {
  const claims: Record<string, unknown> = {
    sub: overrides.sub ?? "user-1",
    scope: overrides.scope ?? "openid accounts:read transfers:write",
    client_id: "sample",
    ...(overrides.acr !== undefined ? { acr: overrides.acr } : { acr: "urn:verifyx:aal:1" }),
    ...(overrides.auth_time !== undefined ? { auth_time: overrides.auth_time } : {}),
    ...(overrides.cnf !== undefined ? { cnf: overrides.cnf } : {}),
  };
  const signer = new SignJWT(claims)
    .setProtectedHeader({ alg: overrides.alg ?? "ES256", typ: overrides.typ ?? "at+JWT" })
    .setIssuer(overrides.iss ?? ISSUER)
    .setAudience(overrides.aud ?? AUDIENCE)
    .setIssuedAt(NOW / 1000 - 30)
    .setExpirationTime(overrides.exp ?? NOW / 1000 + 600)
    .setJti(`jti-${Math.random()}`);
  return signer.sign(overrides.key ?? accessKey);
}

async function dpopProof(token: string, method: string, path: string, overrides: { htu?: string; htm?: string; iat?: number; jti?: string; ath?: string; jwk?: JWK } = {}): Promise<string> {
  const ath = overrides.ath ?? createHash("sha256").update(token).digest("base64url");
  return new SignJWT({ htu: overrides.htu ?? `${base}${path}`, htm: overrides.htm ?? method, ath })
    .setProtectedHeader({ alg: "ES256", typ: "dpop+jwt", jwk: overrides.jwk ?? dpopPublic })
    .setIssuedAt(overrides.iat ?? NOW / 1000)
    .setJti(overrides.jti ?? `proof-${Math.random()}`)
    .sign(dpopKey);
}

function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${base}${path}`, init);
}

before(async () => {
  const access = await generateKeyPair("ES256");
  accessKey = access.privateKey;
  accessPublic = await exportJWK(access.publicKey);
  const dpop = await generateKeyPair("ES256");
  dpopKey = dpop.privateKey;
  dpopPublic = await exportJWK(dpop.publicKey);
  jwks = createLocalJWKSet({ keys: [accessPublic] });
  let handler: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => Promise<void> = () => Promise.resolve();
  server = createServer((req, res) => {
    handler(req, res).catch(() => {
      res.writeHead(500);
      res.end();
    });
  });
  await listen(server);
  const address = server.address();
  assert(address !== null && typeof address === "object");
  base = `http://localhost:${address.port}`;
  handler = createApi({ issuer: ISSUER, audience: AUDIENCE, jwks, publicUrl: base, allowedOrigin: APP_ORIGIN, now: () => NOW, log: (entry) => logs.push(entry) });
});

after(() => {
  server.close();
});

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

describe("configurable scopes", () => {
  it("honors readScope and transferScope, and 403s carry the configured name", async () => {
    const scopedHandler = createApi({
      issuer: ISSUER,
      audience: AUDIENCE,
      jwks,
      publicUrl: "",
      allowedOrigin: APP_ORIGIN,
      readScope: "orders:read",
      transferScope: "orders:write",
      now: () => NOW,
      log: (entry) => logs.push(entry),
    });
    const scoped = createServer((req, res) => {
      scopedHandler(req, res).catch(() => {
        res.writeHead(500);
        res.end();
      });
    });
    await listen(scoped);
    const address = scoped.address();
    assert(address !== null && typeof address === "object");
    const scopedBase = `http://localhost:${address.port}`;
    try {
      const ok = await fetch(`${scopedBase}/v1/accounts`, { headers: { authorization: `Bearer ${await signToken({ scope: "openid orders:read" })}` } });
      assert.equal(ok.status, 200);
      const denied = await fetch(`${scopedBase}/v1/accounts`, { headers: { authorization: `Bearer ${await signToken({ scope: "openid accounts:read" })}` } });
      assert.equal(denied.status, 403);
      assert.match(denied.headers.get("www-authenticate") ?? "", /scope="orders:read"/);
      const transfer = await fetch(`${scopedBase}/v1/transfers`, {
        method: "POST",
        headers: { authorization: `Bearer ${await signToken({ scope: "openid orders:read orders:write", acr: "urn:verifyx:aal:2", auth_time: NOW / 1000 })}`, "content-type": "application/json" },
        body: JSON.stringify({ fromAccountId: "acc_checking", to: { type: "payee", payeeId: "pay_power" }, amountCents: 100 }),
      });
      assert.equal(transfer.status, 201);
    } finally {
      scoped.close();
    }
  });
});

async function errorCode(res: Response): Promise<string> {
  const body: unknown = await res.json();
  assert.ok(isRecord(body) && typeof body.error === "string");
  return body.error;
}

async function accountList(res: Response): Promise<{ id: string; balanceCents: number }[]> {
  const body: unknown = await res.json();
  assert.ok(isRecord(body) && Array.isArray(body.accounts));
  const out: { id: string; balanceCents: number }[] = [];
  for (const item of body.accounts) {
    assert.ok(isRecord(item) && typeof item.id === "string" && typeof item.balanceCents === "number");
    out.push({ id: item.id, balanceCents: item.balanceCents });
  }
  return out;
}

async function transferField<T>(res: Response, pick: (transfer: Record<string, unknown>) => T): Promise<T> {
  const body: unknown = await res.json();
  assert.ok(isRecord(body) && isRecord(body.transfer));
  return pick(body.transfer);
}

describe("authentication", () => {
  it("accepts a valid Bearer token", async () => {
    const res = await api("/v1/accounts", { headers: { authorization: `Bearer ${await signToken()}` } });
    assert.equal(res.status, 200);
    assert.ok((await accountList(res)).length >= 3);
  });

  it("rejects a wrong audience, issuer, expiry, signature, alg and typ", async () => {
    const cases: { name: string; token: Promise<string> }[] = [
      { name: "aud", token: signToken({ aud: "https://other.example" }) },
      { name: "iss", token: signToken({ iss: "https://evil.example" }) },
      { name: "expired", token: signToken({ exp: NOW / 1000 - 600 }) },
      { name: "typ", token: signToken({ typ: "JWT" }) },
    ];
    for (const c of cases) {
      const res = await api("/v1/accounts", { headers: { authorization: `Bearer ${await c.token}` } });
      assert.equal(res.status, 401, c.name);
      assert.match(res.headers.get("www-authenticate") ?? "", /invalid_token/);
    }
    const wrongKey = await generateKeyPair("ES256");
    const res = await api("/v1/accounts", { headers: { authorization: `Bearer ${await signToken({ key: wrongKey.privateKey })}` } });
    assert.equal(res.status, 401);
    const hs256 = new SignJWT({ sub: "u", scope: "accounts:read" })
      .setProtectedHeader({ alg: "HS256", typ: "at+JWT" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setExpirationTime(NOW / 1000 + 600)
      .sign(createHash("sha256").update("secret").digest());
    const hs = await api("/v1/accounts", { headers: { authorization: `Bearer ${hs256}` } });
    assert.equal(hs.status, 401);
  });

  it("rejects a missing token with a realm challenge", async () => {
    const res = await api("/v1/accounts");
    assert.equal(res.status, 401);
    assert.match(res.headers.get("www-authenticate") ?? "", /Bearer realm="harbor-bank"/);
  });

  it("rejects a missing scope with 403 insufficient_scope", async () => {
    const res = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await signToken({ scope: "openid accounts:read" })}`, "content-type": "application/json" },
      body: JSON.stringify({ fromAccountId: "acc_checking", to: { type: "payee", payeeId: "pay_power" }, amountCents: 100 }),
    });
    assert.equal(res.status, 403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    assert.match(challenge, /insufficient_scope/);
    assert.match(challenge, /scope="transfers:write"/);
  });
});

describe("step-up", () => {
  const body = { fromAccountId: "acc_checking", to: { type: "account", accountId: "acc_savings" }, amountCents: 1000 };

  it("challenges a transfer at AAL1 with acr_values and max_age", async () => {
    const res = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await signToken({ acr: "urn:verifyx:aal:1", auth_time: NOW / 1000 })}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 401);
    const challenge = stepUpChallenge(res);
    assert.deepEqual(challenge, { acrValues: "urn:verifyx:aal:2", maxAge: 300 });
  });

  it("challenges a stale auth_time", async () => {
    const res = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await signToken({ acr: "urn:verifyx:aal:2", auth_time: NOW / 1000 - 600 })}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 401);
    assert.deepEqual(stepUpChallenge(res), { acrValues: "urn:verifyx:aal:2", maxAge: 300 });
  });

  it("completes the transfer at AAL2 and moves balances", async () => {
      const before = await api("/v1/accounts", { headers: { authorization: `Bearer ${await signToken()}` } });
    const accounts = await accountList(before);
    const res = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await signToken({ acr: "urn:verifyx:aal:2", auth_time: NOW / 1000 })}`, "content-type": "application/json", "idempotency-key": "key-1" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 201);
    const status = await transferField(res, (t) => t.status);
    assert.equal(status, "completed");
    const after = await api("/v1/accounts", { headers: { authorization: `Bearer ${await signToken()}` } });
    const updated = await accountList(after);
    const find = (list: { id: string; balanceCents: number }[], id: string) => list.find((a) => a.id === id)?.balanceCents;
    assert.equal(find(updated, "acc_checking"), (find(accounts, "acc_checking") ?? 0) - 1000);
    assert.equal(find(updated, "acc_savings"), (find(accounts, "acc_savings") ?? 0) + 1000);
  });

  it("replays the same idempotency key to the same transfer", async () => {
    const token = await signToken({ acr: "urn:verifyx:aal:2", auth_time: NOW / 1000 });
    const send = () =>
      api("/v1/transfers", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": "key-replay" },
        body: JSON.stringify(body),
      });
    const first = await transferField(await send(), (t) => t.id);
    const second = await transferField(await send(), (t) => t.id);
    assert.equal(first, second);
  });
});

describe("transfer validation", () => {
  const token = () => signToken({ acr: "urn:verifyx:aal:2", auth_time: NOW / 1000 });

  it("409 on insufficient funds", async () => {
    const res = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: JSON.stringify({ fromAccountId: "acc_checking", to: { type: "payee", payeeId: "pay_power" }, amountCents: 99_999_999 }),
    });
    assert.equal(res.status, 409);
    assert.equal(await errorCode(res), "insufficient_funds");
  });

  it("422 same_account and invalid_source", async () => {
    const same = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: JSON.stringify({ fromAccountId: "acc_checking", to: { type: "account", accountId: "acc_checking" }, amountCents: 100 }),
    });
    assert.equal(same.status, 422);
    assert.equal(await errorCode(same), "same_account");
    const credit = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: JSON.stringify({ fromAccountId: "acc_credit", to: { type: "payee", payeeId: "pay_power" }, amountCents: 100 }),
    });
    assert.equal(credit.status, 422);
    assert.equal(await errorCode(credit), "invalid_source");
  });

  it("404 on another user's account and on an unknown payee", async () => {
    const res = await api("/v1/accounts/acc_unknown/transactions", { headers: { authorization: `Bearer ${await token()}` } });
    assert.equal(res.status, 404);
    const badPayee = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: JSON.stringify({ fromAccountId: "acc_checking", to: { type: "payee", payeeId: "pay_nope" }, amountCents: 100 }),
    });
    assert.equal(badPayee.status, 404);
  });

  it("400 on bad JSON and on an oversized body", async () => {
    const bad = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(bad.status, 400);
    const big = await api("/v1/transfers", {
      method: "POST",
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: JSON.stringify({ pad: "x".repeat(17 * 1024) }),
    });
    assert.equal(big.status, 400);
  });
});

describe("DPoP", () => {
  it("rejects a bound token sent as Bearer", async () => {
    const { calculateJwkThumbprint } = await import("jose");
    const jkt = await calculateJwkThumbprint(dpopPublic);
    const res = await api("/v1/accounts", { headers: { authorization: `Bearer ${await signToken({ cnf: { jkt } })}` } });
    assert.equal(res.status, 401);
    assert.match(res.headers.get("www-authenticate") ?? "", /^DPoP/);
  });

  it("accepts a valid DPoP proof", async () => {
    const { calculateJwkThumbprint } = await import("jose");
    const jkt = await calculateJwkThumbprint(dpopPublic);
    const token = await signToken({ cnf: { jkt } });
    const proof = await dpopProof(token, "GET", "/v1/accounts");
    const res = await api("/v1/accounts", { headers: { authorization: `DPoP ${token}`, dpop: proof } });
    assert.equal(res.status, 200);
  });

  it("rejects bad ath, htu, htm, stale iat, jkt mismatch and replayed jti", async () => {
    const { calculateJwkThumbprint } = await import("jose");
    const jkt = await calculateJwkThumbprint(dpopPublic);
    const token = await signToken({ cnf: { jkt } });
    const send = (proof: Promise<string>) => proof.then((p) => api("/v1/accounts", { headers: { authorization: `DPoP ${token}`, dpop: p } }));
    for (const [name, proof] of [
      ["ath", dpopProof(token, "GET", "/v1/accounts", { ath: "bad" })],
      ["htu", dpopProof(token, "GET", "/v1/accounts", { htu: `${base}/v1/other` })],
      ["htm", dpopProof(token, "GET", "/v1/accounts", { htm: "POST" })],
      ["iat", dpopProof(token, "GET", "/v1/accounts", { iat: NOW / 1000 - 300 })],
      ["jkt", dpopProof(token, "GET", "/v1/accounts", { jwk: accessPublic })],
    ] as const) {
      const res = await send(proof);
      assert.equal(res.status, 401, name);
    }
    // Replay: the same proof jti twice is rejected the second time.
    const jti = `replayed-${Math.random()}`;
    const first = await send(dpopProof(token, "GET", "/v1/accounts", { jti }));
    assert.equal(first.status, 200);
    const second = await send(dpopProof(token, "GET", "/v1/accounts", { jti }));
    assert.equal(second.status, 401);
  });
});

describe("CORS and logging", () => {
  it("answers preflight for the allowed origin only", async () => {
    const ok = await api("/v1/accounts", { method: "OPTIONS", headers: { origin: APP_ORIGIN } });
    assert.equal(ok.headers.get("access-control-allow-origin"), APP_ORIGIN);
    const evil = await api("/v1/accounts", { method: "OPTIONS", headers: { origin: "https://evil.example" } });
    assert.equal(evil.headers.get("access-control-allow-origin"), null);
  });

  it("never logs a token or proof", async () => {
    const { calculateJwkThumbprint } = await import("jose");
    const jkt = await calculateJwkThumbprint(dpopPublic);
    const token = await signToken({ cnf: { jkt } });
    const proof = await dpopProof(token, "GET", "/v1/accounts");
    await api("/v1/accounts", { headers: { authorization: `DPoP ${token}`, dpop: proof } });
    const serialized = JSON.stringify(logs);
    assert.ok(!serialized.includes(token));
    assert.ok(!serialized.includes(proof));
    assert.ok(!serialized.includes("user-1"));
  });
});
