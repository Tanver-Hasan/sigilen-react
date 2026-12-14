import type { IncomingMessage, ServerResponse } from "node:http";
import type { JWTVerifyGetKey } from "jose";
import { AAL2_OR_HIGHER, authenticate, scopeFailure, stepUpFailure, type AccessClaims } from "./auth.js";
import { seedBank, type BankState, type Transfer } from "./seed.js";

export interface ApiLogEntry {
  readonly event: "request";
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly error?: string;
}

export interface ApiOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly jwks: JWTVerifyGetKey;
  readonly publicUrl: string;
  readonly allowedOrigin: string;
  readonly readScope?: string;
  readonly transferScope?: string;
  readonly now?: () => number;
  readonly log?: (entry: ApiLogEntry) => void;
}

const MAX_BODY = 16 * 1024;
const STEP_UP_MAX_AGE_S = 300;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createApi(options: ApiOptions): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const now = options.now ?? Date.now;
  const readScope = options.readScope ?? "accounts:read";
  const transferScope = options.transferScope ?? "transfers:write";
  const states = new Map<string, BankState>();
  const stateFor = (sub: string): BankState => {
    let state = states.get(sub);
    if (state === undefined) {
      state = seedBank(sub, now);
      states.set(sub, state);
    }
    return state;
  };

  const send = (req: IncomingMessage, res: ServerResponse, status: number, body: unknown, extra?: Record<string, string>) => {
    const origin = req.headers.origin;
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-expose-headers", "WWW-Authenticate, DPoP-Nonce");
    if (origin === options.allowedOrigin) res.setHeader("access-control-allow-origin", origin);
    for (const [name, value] of Object.entries(extra ?? {})) res.setHeader(name, value);
    res.writeHead(status);
    res.end(JSON.stringify(body));
    options.log?.({ event: "request", method: req.method ?? "", path: pathOf(req), status, error: isObject(body) && typeof body.error === "string" ? body.error : undefined });
  };

  const pathOf = (req: IncomingMessage): string => new URL(req.url ?? "/", "http://localhost").pathname;

  const readBody = (req: IncomingMessage): Promise<{ ok: true; value: unknown } | { ok: false; kind: "too_large" | "bad_json" }> =>
    new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let over = false;
      req.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          over = true;
          return;
        }
        if (!over) chunks.push(chunk);
      });
      req.on("end", () => {
        if (over) {
          resolve({ ok: false, kind: "too_large" });
          return;
        }
        try {
          resolve({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        } catch {
          resolve({ ok: false, kind: "bad_json" });
        }
      });
      req.on("error", () => resolve({ ok: false, kind: "bad_json" }));
    });

  const authorize = async (req: IncomingMessage, res: ServerResponse, needed: string): Promise<{ claims: AccessClaims; scheme: "Bearer" | "DPoP" } | null> => {
    const auth = await authenticate({
      issuer: options.issuer,
      audience: options.audience,
      jwks: options.jwks,
      publicUrl: options.publicUrl,
      method: req.method ?? "",
      path: pathOf(req),
      headers: {
        authorization: req.headers.authorization,
        dpop: typeof req.headers.dpop === "string" ? req.headers.dpop : undefined,
      },
      now,
    });
    if (!auth.ok) {
      send(req, res, auth.status, { error: auth.code }, { "www-authenticate": auth.challenge });
      return null;
    }
    if (!auth.claims.scope.includes(needed)) {
      const failure = scopeFailure(auth.scheme, needed);
      send(req, res, failure.status, { error: failure.code }, { "www-authenticate": failure.challenge });
      return null;
    }
    return { claims: auth.claims, scheme: auth.scheme };
  };

  return async (req, res) => {
    const path = pathOf(req);
    const origin = req.headers.origin;
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...(origin === options.allowedOrigin
          ? {
              "access-control-allow-origin": origin,
              "access-control-allow-methods": "GET, POST, OPTIONS",
              "access-control-allow-headers": "authorization, dpop, content-type, idempotency-key",
              "access-control-max-age": "600",
            }
          : {}),
        vary: "Origin",
      });
      res.end();
      options.log?.({ event: "request", method: "OPTIONS", path, status: 204 });
      return;
    }
    if (req.method === "GET" && path === "/health") {
      send(req, res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && path === "/v1/me") {
      const auth = await authorize(req, res, readScope);
      if (auth === null) return;
      send(req, res, 200, {
        sub: auth.claims.sub,
        scope: auth.claims.scope,
        acr: auth.claims.acr,
        authTime: auth.claims.authTime,
        bound: auth.claims.bound,
      });
      return;
    }

    if (req.method === "GET" && path === "/v1/accounts") {
      const auth = await authorize(req, res, readScope);
      if (auth === null) return;
      const state = stateFor(auth.claims.sub);
      send(req, res, 200, {
        accounts: state.accounts.map((account) => ({
          id: account.id,
          type: account.type,
          name: account.name,
          mask: account.mask,
          currency: account.currency,
          balanceCents: account.balanceCents,
          availableCents: account.availableCents,
        })),
      });
      return;
    }

    const txMatch = /^\/v1\/accounts\/([^/]+)\/transactions$/.exec(path);
    if (req.method === "GET" && txMatch !== null) {
      const auth = await authorize(req, res, readScope);
      if (auth === null) return;
      const accountId = txMatch[1];
      const state = stateFor(auth.claims.sub);
      const account = state.accounts.find((a) => a.id === accountId);
      if (account === undefined) {
        send(req, res, 404, { error: "not_found" });
        return;
      }
      const url = new URL(req.url ?? "/", "http://localhost");
      const limitParam = url.searchParams.get("limit");
      const limit = limitParam === null ? 20 : Math.max(1, Math.min(100, Number.parseInt(limitParam, 10) || 20));
      const cursor = url.searchParams.get("cursor");
      const all = state.transactions.get(account.id) ?? [];
      const start = cursor === null || cursor === "" ? 0 : Number.parseInt(cursor, 10) || 0;
      const page = all.slice(start, start + limit);
      const next = start + limit < all.length ? String(start + limit) : null;
      send(req, res, 200, { transactions: page, nextCursor: next });
      return;
    }

    if (req.method === "GET" && path === "/v1/payees") {
      const auth = await authorize(req, res, readScope);
      if (auth === null) return;
      send(req, res, 200, { payees: stateFor(auth.claims.sub).payees });
      return;
    }

    if (req.method === "POST" && path === "/v1/transfers") {
      const auth = await authorize(req, res, transferScope);
      if (auth === null) return;
      if (auth.claims.acr === null || !AAL2_OR_HIGHER.has(auth.claims.acr) || auth.claims.authTime === null || now() - auth.claims.authTime * 1000 > STEP_UP_MAX_AGE_S * 1000) {
        const failure = stepUpFailure(auth.scheme);
        send(req, res, failure.status, { error: failure.code }, { "www-authenticate": failure.challenge });
        return;
      }
      const body = await readBody(req);
      if (!body.ok) {
        send(req, res, 400, { error: "invalid_request", message: body.kind === "too_large" ? "body too large" : "invalid JSON" });
        return;
      }
      const value = body.value;
      if (!isObject(value) || typeof value.fromAccountId !== "string" || !isObject(value.to) || typeof value.amountCents !== "number" || !Number.isInteger(value.amountCents) || value.amountCents < 1 || value.amountCents > 100_000_000) {
        send(req, res, 400, { error: "invalid_request", message: "invalid transfer shape" });
        return;
      }
      if (value.memo !== undefined && (typeof value.memo !== "string" || value.memo.length > 140)) {
        send(req, res, 400, { error: "invalid_request", message: "memo too long" });
        return;
      }
      const to = value.to;
      const destination = to.type === "account" && typeof to.accountId === "string" ? { type: "account" as const, accountId: to.accountId } : to.type === "payee" && typeof to.payeeId === "string" ? { type: "payee" as const, payeeId: to.payeeId } : null;
      if (destination === null) {
        send(req, res, 400, { error: "invalid_request", message: "invalid destination" });
        return;
      }
      const state = stateFor(auth.claims.sub);
      const idem = req.headers["idempotency-key"];
      if (typeof idem === "string" && idem !== "") {
        const seen = state.transfersByKey.get(idem);
        if (seen !== undefined) {
          send(req, res, 201, { transfer: seen });
          return;
        }
      }
      const from = state.accounts.find((a) => a.id === value.fromAccountId);
      if (from === undefined) {
        send(req, res, 404, { error: "not_found" });
        return;
      }
      if (from.type === "credit") {
        send(req, res, 422, { error: "invalid_source" });
        return;
      }
      if (destination.type === "account" && destination.accountId === from.id) {
        send(req, res, 422, { error: "same_account" });
        return;
      }
      if (from.availableCents < value.amountCents) {
        send(req, res, 409, { error: "insufficient_funds" });
        return;
      }
      let destAccount;
      if (destination.type === "account") {
        destAccount = state.accounts.find((a) => a.id === destination.accountId);
        if (destAccount === undefined) {
          send(req, res, 404, { error: "not_found" });
          return;
        }
      } else if (state.payees.find((p) => p.id === destination.payeeId) === undefined) {
        send(req, res, 404, { error: "not_found" });
        return;
      }
      from.balanceCents -= value.amountCents;
      from.availableCents -= value.amountCents;
      state.txSeq += 1;
      const posted = new Date(now()).toISOString();
      const outTx = {
        id: `tx_${state.txSeq}_out`,
        accountId: from.id,
        postedAt: posted,
        description: destination.type === "payee" ? `Transfer to ${state.payees.find((p) => p.id === destination.payeeId)?.name ?? "payee"}` : `Transfer to ${destAccount?.name ?? "account"}`,
        category: "transfer",
        amountCents: -value.amountCents,
        balanceAfterCents: from.balanceCents,
      };
      state.transactions.get(from.id)?.unshift(outTx);
      if (destAccount !== undefined && destAccount !== null) {
        destAccount.balanceCents += value.amountCents;
        destAccount.availableCents += value.amountCents;
        state.transactions.get(destAccount.id)?.unshift({
          id: `tx_${state.txSeq}_in`,
          accountId: destAccount.id,
          postedAt: posted,
          description: `Transfer from ${from.name}`,
          category: "transfer",
          amountCents: value.amountCents,
          balanceAfterCents: destAccount.balanceCents,
        });
      }
      state.transferSeq += 1;
      const transfer: Transfer = {
        id: `tr_${state.transferSeq}`,
        status: "completed",
        fromAccountId: from.id,
        to: destination,
        amountCents: value.amountCents,
        memo: typeof value.memo === "string" ? value.memo : undefined,
        createdAt: posted,
      };
      if (typeof idem === "string" && idem !== "") state.transfersByKey.set(idem, transfer);
      send(req, res, 201, { transfer });
      return;
    }

    send(req, res, 404, { error: "not_found" });
  };
}
