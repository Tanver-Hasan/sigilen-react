# Harbor Bank demo API

A small `node:http` API the React sample talks to. It plays the resource-server role: it verifies Sigilen access tokens itself and shows what a real API should check.

## What it checks

- **Access token:** `Authorization: Bearer|DPoP <jwt>` verified against the issuer's JWKS (`issuer` + `audience` pinned, `ES256/RS256/PS256` only, `typ` must be `at+JWT`, 30 s clock tolerance).
- **DPoP binding:** when the token carries `cnf.jkt`, the `DPoP` proof must verify (embedded JWK, `dpop+jwt`), match the method and full `htu`, be fresh (±60 s), carry the right `ath` (SHA-256 of the token) and a thumbprint equal to `cnf.jkt`, and its `jti` must not repeat within 120 s. A bound token sent as plain `Bearer` is rejected.
- **Scope:** `READ_SCOPE` for reads, `TRANSFER_SCOPE` for `POST /v1/transfers` (default `accounts:read` / `transfers:write`) — 403 `insufficient_scope` with the configured name in `scope="..."` otherwise.
- **Step-up:** transfers additionally require `acr` at `urn:sigilen:aal:2` or above and an `auth_time` no older than 300 s. Failures get 401 `insufficient_user_authentication` with `acr_values` and `max_age` — the shape `stepUpChallenge()` in `@sigilen/auth` parses.
- **CORS:** only the configured app origin; preflight allows `authorization, dpop, content-type, idempotency-key`.
- **Logging:** one JSON line per request — method, path, status, error code. Never a token, proof or subject.

Endpoints: `GET /health` (public), `GET /v1/me`, `GET /v1/accounts`, `GET /v1/accounts/:id/transactions` (cursor pagination), `GET /v1/payees`, `POST /v1/transfers` (idempotent via `Idempotency-Key`). Data is seeded deterministically per `sub` and held in memory.

## Run

```sh
cp .env.example .env   # set SIGILEN_ISSUER
npm ci
npm run dev            # tsx src/server.ts, listens on :4000
```

Fetches the issuer's openid-configuration once at startup (10 s timeout, no redirect following), requires the `issuer` value to match, and builds the JWKS set from `jwks_uri`.

## Env

| Var | Default |
| --- | --- |
| `SIGILEN_ISSUER` | required |
| `API_AUDIENCE` | `https://api.harbor-bank.example` |
| `API_PUBLIC_URL` | `http://localhost:4000` — used for the DPoP `htu` check |
| `APP_ORIGIN` | `http://localhost:5173` — the only CORS origin |
| `READ_SCOPE` | `accounts:read` — enforced on every read endpoint |
| `TRANSFER_SCOPE` | `transfers:write` — enforced on `POST /v1/transfers` |
| `PORT` | `4000` |

Set `READ_SCOPE=orders:read` and `TRANSFER_SCOPE=orders:write` to run against Sigilen's seeded Northwind API (`API_AUDIENCE=https://api.northwind.example`).

## Test

```sh
npm test          # node:test + jose, local ES256 keys, no network
npm run typecheck
```
