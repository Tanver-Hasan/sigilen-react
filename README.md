# @verifyx/react

React bindings for [`@verifyx/auth`](https://github.com/Tanver-Hasan/verifyx-js): a provider, hooks and a route guard. The protocol, token handling and security rules live in the core and in [CONTRACT.md](./CONTRACT.md); this package adds no protocol logic.

## Status

Pre-release. The provider, session hooks, grant hooks and route guard are available. The [Harbor Bank sample](examples/vite-react) — a Vite + React Router banking dashboard backed by the protected [demo API](examples/demo-api) — shows the full flow: guarded routes, cross-origin grant calls with DPoP, step-up authentication for transfers and hosted account links.

## Install

`@verifyx/auth` is a peer dependency and is not on npm yet; install both packages from their GitHub Release tarballs. This repository is private for now, so the `@verifyx/react` download needs a GitHub token with access (for example `gh release download v0.1.0-alpha.0 -R Tanver-Hasan/verifyx-react`); the `@verifyx/auth` tarball is public.

```bash
npm install https://github.com/Tanver-Hasan/verifyx-react/releases/download/v0.1.0-alpha.0/verifyx-react-0.1.0-alpha.0.tgz
npm install https://github.com/Tanver-Hasan/verifyx-js/releases/download/v0.1.0-alpha.0/verifyx-auth-0.1.0-alpha.0.tgz
```

## Use

Create the client once, outside React, and hand it to the provider:

```tsx
import { createAuthClient } from "@verifyx/auth";
import { VerifyXProvider, useAuth } from "@verifyx/react";

const auth = createAuthClient({ issuer, clientId, redirectUri, resource });

export function Root() {
  return (
    <VerifyXProvider client={auth}>
      <App />
    </VerifyXProvider>
  );
}

function App() {
  const { status, user, isLoading, isAuthenticated, pending, login, logout } = useAuth();
  if (isLoading) return <Spinner />;
  if (!isAuthenticated) return <button onClick={() => login()}>Sign in</button>;
  return (
    <p>
      {user?.name} <button onClick={() => logout()}>Sign out</button>
    </p>
  );
}
```

`useSession()` returns the snapshot alone, and `loginWithPopup` and `stepUp` are on `useAuth()` too. The provider never creates or destroys the client — unmounting it only drops its subscription. The hooks never return tokens; the snapshot carries no token. When a hook does not cover a call, `useAuthClient()` returns the client itself.

## Sign-in options

`login`, `loginWithPopup` and `stepUp` take the core's typed `LoginOptions` / `StepUpOptions` and pass them through unchanged — every typed field (`loginHint`, `prompt`, `maxAge`, `uiLocales`, `acrValues`, `scope`, `resource`, `authorizationDetails`, `responseMode`, `organization`, `connection`, `database`, `display`, `idTokenHint`, `claims`) reaches `authorize`. There is no free-form parameter map: if it isn't on the core type, it isn't sent. `organization` here selects the organization at authorize time only; reading the signed-in organization is `useOrganization` below.

## Organization

`useOrganization()` returns `{ status, organization, error }` where `organization` is `{ id, name, roles }` read from the token claim maps (`org_id`, `org_name`, `org_roles`) — never from UserInfo, and only while authenticated. The `TokenSet` itself never reaches the hook result; tokens stay inside the core. A session signed in without an ID token still resolves its organization here, even though `user` is null.

## Finish the redirect

On mount the provider checks whether the URL is the sign-in callback and finishes it exactly once, even under Strict Mode. The default then navigates with `history.replaceState` to `safeReturnTo(result.appState)`, so the code and state leave the address bar. Pass `onRedirect` to navigate yourself — with React Router, put the provider inside `BrowserRouter` and hand it a `navigate` function:

```tsx
function AuthGate({ children }: { children?: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <VerifyXProvider client={auth} onRedirect={(result) => navigate(safeReturnTo(result.appState))}>
      {children}
    </VerifyXProvider>
  );
}
```

A rejection the core doesn't put on the session snapshot (for example `invalid_state` on a replayed callback) is exposed as `useAuth().redirectError`.

If the app owns a dedicated callback route instead, set `handleRedirect={false}` on the provider and call `useHandleRedirect()` there. It returns `{ status: "loading" | "done" | "error", result, error }`, calls `handleRedirect` once, and does not navigate — the route does.

While a callback redemption is in flight, `useAuth().redirecting` is `true` — the snapshot may already be `anonymous` again because the core clears the callback parameters before finishing the exchange.

## Call an API

`useGrant` returns a grant handle for an API resource. Call `grant.fetch(url)` on it: the token is added at call time and refreshed as needed by the core, and `fetch` refuses any origin outside the grant's `allowedOrigins`. The hook never exposes a token string.

```tsx
import { useGrant } from "@verifyx/react";

export function Orders() {
  const { status, grant, error, retry } = useGrant({
    resource: "https://api.acme.verifyx.example",
    scope: "orders.read",
  });
  if (status === "idle") return null;
  if (status === "loading") return <p>Loading…</p>;
  if (status === "error") return <p role="alert">{error?.message} <button onClick={retry}>Retry</button></p>;
  return <OrdersList fetchOrders={() => grant?.fetch("https://api.acme.verifyx.example/orders")} />;
}
```

The request fields (`resource`, `scope`, `allowedOrigins`) are compared by value, so an inline object literal doesn't cause repeated calls. Signing out, switching user or changing the request drops the old grant immediately — a stale grant is never rendered — and `retry()` re-runs `getGrant` after an error.

`useHasScope(scope, { resource })` is a synchronous check against the current token store — it never fetches and is `false` while a scope is missing or expired. There is no expiry timer (CONTRACT §4.3): an expiry that doesn't change the store shows up on the next render caused by something else.

## Protect a route

`<RequireAuth>` renders its children when the session is authenticated. Otherwise it starts sign-in once, with `appState` set to the current same-origin path (or `returnTo`), and shows `fallback` inside a `role="status"` region. With React Router:

```tsx
import { RequireAuth } from "@verifyx/react";

<Route
  path="/orders"
  element={
    <RequireAuth fallback={<p>Checking sign-in…</p>} errorFallback={(e) => <p>Sign-in failed: {e.code}</p>}>
      <Orders />
    </RequireAuth>
  }
/>
```

- `loginOptions` passes `organization`, `connection`, `prompt` and friends through to `login`; `appState` is always the guard's own same-origin path.
- A failed callback (`useAuth().redirectError`) or a rejected `login` renders `errorFallback` inside `role="alert"`, or the `fallback` when `errorFallback` isn't given. The guard never retries on its own: auto-signing-in again after a failed callback would loop across full page loads.
- While the provider is still finishing a callback URL, the guard waits instead of starting a second sign-in that would abandon the code being redeemed.

## Develop

Node 22 or later.

```bash
npm install
npm test
npm run typecheck
npm run build
```
