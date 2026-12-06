# Design of the VerifyX React SDK

This package connects React to `@verifyx/auth` (`Tanver-Hasan/verifyx-js`). The protocol, token handling and security rules live in the core and in [CONTRACT.md](./CONTRACT.md). This package adds React state, hooks and route guards, and nothing else.

## Standards

- [CONTRACT.md](./CONTRACT.md): the shared SDK contract. §2.9 says an adapter adds no protocol logic.
- [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) and [RFC 10017](https://www.rfc-editor.org/rfc/rfc10017) (browser-based apps), applied through the core.
- React's [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore) contract for external stores and server rendering.

## Shape

```tsx
const auth = createAuthClient({ issuer, clientId, redirectUri, resource, scope }); // from @verifyx/auth

<VerifyXProvider client={auth}>
  <Routes>
    <Route path="/callback" element={<AuthCallback fallback={<Spinner />} />} />
    <Route path="/orders" element={<RequireAuth><Orders /></RequireAuth>} />
  </Routes>
</VerifyXProvider>

function Orders() {
  const { status, user, login, logout } = useAuth();          // snapshot + actions, no tokens
  const grant = useGrant({ resource: API, scope: "orders.read" }); // { status, grant, error }
  const canWrite = useHasScope("orders.write", { resource: API });
  // grant.grant?.fetch(`${API}/orders`)
}
```

| Export | What it does |
| --- | --- |
| `VerifyXProvider` | Puts an app-created client in context. If it is given options instead, it creates the client and destroys it on unmount. |
| `useAuth()` | `useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)`, plus `login(options)`, `logout(options)`, `getGrant(request)` |
| `useGrant(request)` | Calls `getGrant` and returns `{ status: "loading" \| "ready" \| "error", grant, error }`. Re-runs when `resource` or `scope` change. |
| `useHasScope(scope, request)` | The core's `hasScope`, re-evaluated on every snapshot change. Never touches the network. |
| `<RequireAuth>` | Renders its children when authenticated. Otherwise calls `login({ appState: <current same-origin path> })`. Shows `fallback` while loading. |
| `<AuthCallback>` | Calls `handleRedirect` once, then navigates to `safeReturnTo(appState)`. Shows `fallback` and `errorElement`. |

The package depends on no router. `<RequireAuth>` and `<AuthCallback>` take a `navigate` function. A small `react-router` example lives in the sample, not in the package.

## Decisions

**The client is created by the app.** The provider doesn't hide `createAuthClient`. One client per app, created outside React, survives re-renders, Strict Mode double effects and route changes. It's also the same object non-React code (an API layer, a service worker message handler) can use.

**No tokens in React.** Context, state, props and hook results hold the snapshot and grant handles only. A token string in React state ends up in DevTools, error boundaries, logging middleware and serialized state. `useGrant` returns a handle whose `fetch` adds the token at call time.

**`useSyncExternalStore`, not `useState` plus `useEffect`.** The core is already a store with `subscribe` and `getSnapshot`. Copying it into `useState` causes tearing under concurrent rendering and a second source of truth.

**Server rendering shows `loading`.** `getServerSnapshot` always returns `loading` with no user, so a server render never shows a user the server didn't verify, and hydration doesn't mismatch. Server-side sessions (Next.js App Router, Remix, React Router framework mode) need an HttpOnly-cookie server SDK, not this package.

**Callbacks run once.** React 18+ Strict Mode runs effects twice in development. `<AuthCallback>` keeps a module-level guard keyed by the callback URL, so the code isn't redeemed twice. A second redemption fails and looks like a bug.

**Return paths are same-origin.** `<RequireAuth>` passes `location.pathname + search + hash` as `appState`. `<AuthCallback>` navigates only through the core's `safeReturnTo`, which refuses anything else (CONTRACT §2.7).

## What other React SDKs do

| SDK | Kept | Not copied |
| --- | --- | --- |
| [Auth0 React](https://github.com/auth0/auth0-react) | Provider + `useAuth0` + `withAuthenticationRequired` over a framework-agnostic core (`auth0-spa-js`). | `getAccessTokenSilently()` returning a token string to components; a provider that owns the client's options. |
| [react-oidc-context](https://github.com/authts/react-oidc-context) | A thin context over a core library (`oidc-client-ts`); `onSigninCallback` to clean the URL. | A `user` object in context that carries the tokens. |
| [Okta React](https://github.com/okta/okta-react) | An app-created client passed to the provider (`<Security oktaAuth={...}>`); a `LoginCallback` component. | A dependency on a specific router version. |
| [MSAL React](https://github.com/AzureAD/microsoft-authentication-library-for-js/tree/dev/lib/msal-react) | An app-created client (`MsalProvider instance={...}`); authenticated and unauthenticated templates. | Token acquisition as a component concern (`acquireTokenSilent` in components). |
| [Clerk React](https://clerk.com/docs/references/react/overview) | `useSyncExternalStore` with a server snapshot; hooks that return state, not tokens. | `getToken()` as the main way to call APIs. |

## Deferred

- Next.js and other server-rendered frameworks: these need a server SDK with HttpOnly cookie sessions. Until then, the React package is for client-rendered apps.
- React Native: a separate SDK on the native platforms.
- A Suspense-based `useGrant`: add it once React's `use()` patterns settle for this kind of store.
