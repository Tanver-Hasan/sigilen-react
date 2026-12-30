# Design of the Sigilen React SDK

This package connects React to `@sigilen/auth` (`Tanver-Hasan/sigilen-js`). The protocol, token handling and security rules live in the core and in [CONTRACT.md](./CONTRACT.md). This package adds React state, hooks and route guards, and nothing else.

## Standards

- [CONTRACT.md](./CONTRACT.md): the shared SDK contract. §2.9 says an adapter adds no protocol logic.
- [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) and [RFC 10017](https://www.rfc-editor.org/rfc/rfc10017) (browser-based apps), applied through the core.
- React's [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore) contract for external stores and server rendering.

## Shape

```tsx
const auth = createAuthClient({ issuer, clientId, redirectUri, resource, scope }); // from @sigilen/auth

// The provider finishes the redirect on whichever route the callback lands on.
<SigilenProvider client={auth} onRedirect={(result) => navigate(safeReturnTo(result.appState))}>
  <Routes>
    <Route path="/orders" element={<RequireAuth><Orders /></RequireAuth>} />
  </Routes>
</SigilenProvider>

// Or opt out with handleRedirect={false} and finish it on a dedicated route:
function Callback() {
  const { status, result, error } = useHandleRedirect();
  // ...
}

function Orders() {
  const { status, user, login, logout } = useAuth();          // snapshot + actions, no tokens
  const grant = useGrant({ resource: API, scope: "orders.read" }); // { status, grant, error }
  const canWrite = useHasScope("orders.write", { resource: API });
  // grant.grant?.fetch(`${API}/orders`)
}
```

| Export | What it does |
| --- | --- |
| `SigilenProvider({ client, onRedirect?, handleRedirect? })` | Puts an app-created client in context. On mount, when the URL is a callback, it finishes the redirect once and calls `onRedirect(result)`. The default is `history.replaceState` to `safeReturnTo(result.appState)`. `handleRedirect={false}` turns this off. |
| `useAuth()` | The snapshot (`useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)`), `isLoading`, `isAuthenticated`, `login`, `loginWithPopup`, `logout` and `stepUp` (the core's option types, with no extra parameter map), and `pending` for the action this hook started. |
| `useSession()` | The session snapshot only. |
| `useAuthClient()` | The client itself, for the rare call no hook covers. Never a token string. |
| `useGrant(request)` | Calls `getGrant` and returns `{ status: "idle" \| "loading" \| "ready" \| "error", grant, error, retry }`. `idle` while signed out. Re-runs when `resource`, `scope` or the signed-in `sub` change. Never reads the token. |
| `useHasScope(scope, request)` | The core's `hasScope`, re-evaluated on every snapshot change. Never touches the network. |
| `useHandleRedirect()` | With `handleRedirect={false}`: finishes the redirect once on a callback route and returns `{ status, result, error }`. |
| `<RequireAuth>` | Renders its children when authenticated. Otherwise calls `login({ appState: <current same-origin path> })` once. Shows `fallback` while loading, `errorFallback` on failure. It never signs in while `redirectError` is set (a failed callback would loop across page loads) or while the location is a callback the provider is still finishing (a second sign-in would abandon the code being redeemed). |

The package depends on no router. `<RequireAuth>` and `onRedirect` take the app's `navigate` function. A small `react-router` example lives in the sample, not in the package.

## Packaging

- ESM only, with `"use client"` on the entry.
- Peer dependencies: `react` 18.2+ or 19, and `@sigilen/auth`. No router.

## Decisions

**The client is created by the app, and the provider never destroys it.** The provider doesn't hide `createAuthClient`. One client per app, created outside React, survives re-renders, Strict Mode double effects and route changes. It's also the same object non-React code (an API layer, a service worker message handler) can use. The provider takes a client only — never options — because React 18 Strict Mode unmounts and remounts, and a provider-owned client would be destroyed and then reused after `destroy()`.

**The provider finishes the redirect.** No callback route is needed. On mount, the provider checks `isAuthorizationCallback(location.href)` and calls `handleRedirect` once per callback URL. An app that wants a dedicated route sets `handleRedirect={false}` and uses `useHandleRedirect`, which shares the same guard. Strict Mode runs effects twice; the core now shares one in-flight redemption for concurrent calls on the same URL (Tanver-Hasan/sigilen-js#31), and the provider still guards so `handleRedirect` is not invoked twice.

**No tokens in React.** Context, state, props and hook results hold the snapshot and grant handles only. A token string in React state ends up in DevTools, error boundaries, logging middleware and serialized state. `useGrant` returns a handle whose `fetch` adds the token at call time.

**`useSyncExternalStore`, not `useState` plus `useEffect`.** The core is already a store with `subscribe` and `getSnapshot`. Copying it into `useState` causes tearing under concurrent rendering and a second source of truth.

**Server rendering shows `loading`.** `getServerSnapshot` always returns `loading` with no user, so a server render never shows a user the server didn't verify, and hydration doesn't mismatch. Server-side sessions (Next.js App Router, Remix, React Router framework mode) need an HttpOnly-cookie server SDK, not this package.

**Return paths are same-origin.** `<RequireAuth>` passes `location.pathname + search + hash` as `appState`. After the redirect, the app navigates only through the core's `safeReturnTo`, which refuses anything else (CONTRACT §2.7).

**Organization administration is an entry of its own.** `@sigilen/react/org-admin` is for one page of an application, so the main entry does not load it. Its provider takes an `OrganizationApiClient` from the core and does not know whether a proxy or a token is behind it. The parts:

- belong to one organization: its id is pinned into every call, and another organization or another client gives them a new key, so that nothing of the old one can be clicked;
- show only what the server says the person may use, and leave every decision to the server;
- never repeat a change after a new sign-in or an approval, because the person may have changed their mind;
- say that the result is unknown when a change got no usable answer, because "try again" could make it twice;
- hand off to the hosted portal for anything that shows a one-time secret;
- have no styles and no state library: plain elements, class names, and text that can be replaced.

## What other React SDKs do

| SDK | Kept | Not copied |
| --- | --- | --- |
| [Auth0 React](https://github.com/auth0/auth0-react) 2.31.0 | A provider over `auth0-spa-js`, which now also accepts a pre-built `client` prop; the redirect is handled inside the provider behind a `didInitialise` ref; it ships `'use client'`; `useAuth0Suspense` needs React 19. | `getAccessTokenSilently()` token strings. |
| [react-oidc-context](https://github.com/authts/react-oidc-context) 3.3.1 on `oidc-client-ts` 3.5 | Thin context; `hasAuthParams`; `withAuthenticationRequired`; `useAutoSignin`; `onSigninCallback`. | `user.access_token` in context; its docs suggest `localStorage`. |
| [MSAL React](https://github.com/AzureAD/microsoft-authentication-library-for-js/tree/dev/lib/msal-react) 5.9.0 | `MsalProvider instance={...}`; `AuthenticatedTemplate`/`UnauthenticatedTemplate`; interaction status. | Token acquisition left to components. |
| [Okta React](https://github.com/okta/okta-react) 6.11.0 | An app-created client; a `restoreOriginalUri` callback. | A peer dependency on `react-router-dom`. |
| [AXA react-oidc](https://github.com/AxaFrance/react-oidc) 7.30.5 | `useOidcFetchForResource`, a fetch per resource like our grant handle. | Service-worker token storage (RFC 10017). |
| [Logto React](https://github.com/logto-io/js) 4.1.3 | `useHandleSignInCallback`, a dedicated callback hook. | — |
| [Kinde React](https://github.com/kinde-oss/kinde-auth-react) 5.14.0 | Router helpers in a separate `react-router` subpath export. | Activity-timeout timers. |

## Deferred

- A Suspense hook (`useAuth0Suspense`-style): add it once React's `use()` patterns settle for this kind of store.
- `Authenticated`/`Unauthenticated` components.
- My Account hooks.
- A `react-router` subpath export.
- Next.js and other server-rendered frameworks: these need a server SDK with HttpOnly cookie sessions. Until then, the React package is for client-rendered apps.
- React Native: a separate SDK on the native platforms.
