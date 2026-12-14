# Harbor Bank — `@verifyx/react` sample

A demo banking dashboard that shows what `@verifyx/react` looks like in a real app: a public landing page, a signed-in dashboard, DPoP-bound API calls, scope checks, step-up authentication for transfers, and links into the hosted account pages. It talks to the protected demo API in [`../demo-api`](../demo-api).

No token is ever rendered, logged or stored by this code. API calls go through a **grant handle** (`useGrant`), which attaches the token and the DPoP proof itself.

## Tenant setup

In your VerifyX tenant:

1. **Register a public SPA client** with redirect URI `http://localhost:5173/` and post-logout redirect `http://localhost:5173/`.
2. **Register an API (resource server)** with identifier `https://api.harbor-bank.example` and scopes `accounts:read` and `transfers:write`.
3. **Grant the client those scopes** on that API.
4. *Optional but recommended:* mark `transfers:write` as requiring **`urn:verifyx:aal:2`** with max age 300. The token endpoint then leaves the scope out of the access token until the user reaches AAL2 — the app exercises the step-up path.
5. Enable at least one **MFA factor** (TOTP, email or passkey) so users can reach AAL2.
6. **CORS:** until [Tanver-Hasan/VerifyX#2384](https://github.com/Tanver-Hasan/VerifyX/issues/2384) lands, discovery and JWKS responses don't carry `Access-Control-Allow-Origin`. In dev this app's Vite server proxies just those three well-known paths (`src/discovery-proxy.ts`, wired in `vite.config.ts`). A production deployment needs the issuer to allow the app's origin on discovery and JWKS directly.

## Run it

Terminal 1 — the demo API (see `../demo-api/README.md`):

```sh
cd examples/demo-api
cp .env.example .env   # set VERIFYX_ISSUER
npm ci && npm run dev  # listens on :4000
```

Terminal 2 — the app:

```sh
cd examples/vite-react
cp .env.example .env.local   # set VITE_VERIFYX_ISSUER and VITE_VERIFYX_CLIENT_ID
npm ci && npm run dev        # http://localhost:5173/
```

## Configuration (`.env.local`)

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_VERIFYX_ISSUER` | required | Your tenant issuer |
| `VITE_VERIFYX_CLIENT_ID` | required | The public SPA client |
| `VITE_VERIFYX_REDIRECT_URI` | `http://localhost:5173/` | Must match the registered redirect |
| `VITE_VERIFYX_RESOURCE` | `https://api.harbor-bank.example` | The API audience |
| `VITE_BANK_API_URL` | `http://localhost:4000` | Where `examples/demo-api` listens |
| `VITE_BANK_READ_SCOPE` | `accounts:read` | Read-scope name; also derives the sign-in scope |
| `VITE_BANK_TRANSFER_SCOPE` | `transfers:write` | Transfer-scope name; gates the transfer page |
| `VITE_VERIFYX_SCOPE` | derived from the two above | `openid profile email offline_access <read> <transfer>` |

### Running against the seeded Northwind API

VerifyX seeds a **Northwind** resource server, `https://api.northwind.example`, with scopes `orders:read orders:write catalog:read`. To run Harbor Bank against it:

- `examples/demo-api/.env`: `API_AUDIENCE=https://api.northwind.example`, `READ_SCOPE=orders:read`, `TRANSFER_SCOPE=orders:write`.
- `examples/vite-react/.env.local`: `VITE_VERIFYX_RESOURCE=https://api.northwind.example`, `VITE_BANK_READ_SCOPE=orders:read`, `VITE_BANK_TRANSFER_SCOPE=orders:write`.

Grant the SPA client `orders:read` and `orders:write` on that API, and optionally mark `orders:write` as needing `urn:verifyx:aal:2`.

## What it demonstrates

- `<RequireAuth>` guarding `/app/*`, `onRedirect` → `safeReturnTo(appState)`.
- `useGrant({ resource, allowedOrigins })` calling an API on another origin with DPoP.
- `useHasScope` gating the transfer form.
- **Step-up**: a missing `transfers:write` scope *and* an RFC 9470 `insufficient_user_authentication` challenge from the API both lead to `stepUp({ acrValues, maxAge, appState })`. The transfer draft survives the redirect in `sessionStorage` (no tokens) and resumes on `/app/transfer?resume=1`.
- `useOrganization` for the org badge, `useAuthClient().account.hostedUrl(page)` for hosted security/passkey/sessions/password links.
- Loading (`role="status"`), error (`role="alert"` + retry), empty and anonymous states throughout.

## Tests

```sh
npm test   # vitest: full flows against a mocked client + contract-shaped fake API
npm run build
```
