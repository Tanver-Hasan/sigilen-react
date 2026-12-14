# VerifyX React sample (Vite + React Router)

Sign in with VerifyX, finish the redirect, read the organization claims, check a scope, call an API through a grant handle and sign out — end to end, with no token ever reaching the app code.

## Register a public client in VerifyX

In your tenant, register a **public client** (authorization code flow with S256 PKCE, **no client secret**):

- Redirect URI: `http://localhost:5173/`
- Post-logout redirect URI: `http://localhost:5173/`
- Scopes: `openid profile email offline_access`
- Optional: an API resource (for example `https://api.tracker.example`) to exercise `useGrant` and `useHasScope` against a real audience.
- If your tenant requires CORS registration, allow the web origin `http://localhost:5173`.

## Configure

```sh
cp .env.example .env.local
```

Set `VITE_VERIFYX_ISSUER` (`https://<tenant>.verifyx.example`) and `VITE_VERIFYX_CLIENT_ID`. The rest are optional; see `.env.example` for defaults — except that `VITE_VERIFYX_API_URL` is **required** when `VITE_VERIFYX_RESOURCE` is set, and it must be on that resource's origin (a grant handle refuses to fetch any other origin). `.env.local` is git-ignored — never commit real values.

## Run

The sample consumes the **built** package (`file:../..` with `install-links=true` packs the root's `dist/`), so build the library first:

```sh
npm ci && npm run build                       # repo root
npm install --prefix examples/vite-react      # installs @verifyx/react from the packed dist
npm run dev --prefix examples/vite-react
```

Open http://localhost:5173/. Without `.env.local` the app shows a setup screen listing the missing variables.

### Why there's a dev proxy

Until [Tanver-Hasan/VerifyX#2384](https://github.com/Tanver-Hasan/VerifyX/issues/2384) is fixed, the issuer serves `/.well-known/openid-configuration` and `/.well-known/jwks.json` without `Access-Control-Allow-Origin` for the dev origin, so a browser can't fetch them directly. In dev only, Vite proxies exactly those three paths under `/__verifyx-discovery`; `/token`, `/userinfo`, `/revoke` and API calls still go straight to the issuer, so the real CORS path is exercised. A production deployment needs the issuer to allow the app's origin on discovery and JWKS (or #2384 fixed) — the proxy is not part of the built app.

## What it demonstrates

| Screen | Shows |
| --- | --- |
| `/` | Public page; header session state (`loading`, `redirectError` with retry, session-ended error). |
| `/profile` | `<RequireAuth>` starts sign-in with the current path as `appState`; user name/email/sub; `useOrganization()` from token claims; `useHasScope()` check; `useGrant()` + `grant.fetch()` API call showing the HTTP status and response body (the API's data, never a token); `logout()` with a post-logout `returnTo`. |
| Callback | The provider finishes the redirect once and `onRedirect` navigates via `safeReturnTo` through `useNavigate`, so the code and state leave the address bar. |

## Test / build

```sh
npm test --prefix examples/vite-react        # Vitest + RTL against a mocked @verifyx/auth
npm run build --prefix examples/vite-react   # tsc --noEmit + vite build
```
