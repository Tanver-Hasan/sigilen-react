# @sigilen/react

[Guides](docs/wiki/Home.md) | [Quickstart](docs/wiki/Quickstart.md) | [Hooks](docs/wiki/Hooks-and-grants.md) | [Routing](docs/wiki/Routes-and-callbacks.md) | [Wiki](https://github.com/Tanver-Hasan/sigilen-react/wiki)

React bindings for [`@sigilen/auth`](https://github.com/Tanver-Hasan/sigilen-js): a provider, hooks and a route guard. The protocol, token handling and security rules live in the core and in [CONTRACT.md](./CONTRACT.md); this package adds no protocol logic.

## Status

Pre-release. The provider, session hooks, grant hooks and route guard are available. The [Harbor Bank sample](examples/vite-react) — a Vite + React Router banking dashboard backed by the protected [demo API](examples/demo-api) — shows the full flow: guarded routes, cross-origin grant calls with DPoP, step-up authentication for transfers and hosted account links.

## Install

Install the adapter and its `@sigilen/auth` peer together from their public GitHub release tarballs in a React 18.2 or 19 app.

```bash
npm install \
  https://github.com/Tanver-Hasan/sigilen-js/releases/download/v0.1.0-alpha.2/sigilen-auth-0.1.0-alpha.2.tgz \
  https://github.com/Tanver-Hasan/sigilen-react/releases/download/v0.1.0-alpha.1/sigilen-react-0.1.0-alpha.1.tgz
```

## Use

Create the client once, outside React, and hand it to the provider:

```tsx
import { createAuthClient } from "@sigilen/auth";
import { SigilenProvider, useAuth } from "@sigilen/react";

const auth = createAuthClient({ issuer, clientId, redirectUri, resource });

export function Root() {
  return (
    <SigilenProvider client={auth}>
      <App />
    </SigilenProvider>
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
    <SigilenProvider client={auth} onRedirect={(result) => navigate(safeReturnTo(result.appState))}>
      {children}
    </SigilenProvider>
  );
}
```

A rejection the core doesn't put on the session snapshot (for example `invalid_state` on a replayed callback) is exposed as `useAuth().redirectError`.

If the app owns a dedicated callback route instead, set `handleRedirect={false}` on the provider and call `useHandleRedirect()` there. It returns `{ status: "loading" | "done" | "error", result, error }`, calls `handleRedirect` once, and does not navigate — the route does.

While a callback redemption is in flight, `useAuth().redirecting` is `true` — the snapshot may already be `anonymous` again because the core clears the callback parameters before finishing the exchange.

## Call an API

`useGrant` returns a grant handle for an API resource. Call `grant.fetch(url)` on it: the token is added at call time and refreshed as needed by the core, and `fetch` refuses any origin outside the grant's `allowedOrigins`. The hook never exposes a token string.

```tsx
import { useGrant } from "@sigilen/react";

export function Orders() {
  const { status, grant, error, retry } = useGrant({
    resource: "https://api.acme.sigilen.example",
    scope: "orders.read",
  });
  if (status === "idle") return null;
  if (status === "loading") return <p>Loading…</p>;
  if (status === "error") return <p role="alert">{error?.message} <button onClick={retry}>Retry</button></p>;
  return <OrdersList fetchOrders={() => grant?.fetch("https://api.acme.sigilen.example/orders")} />;
}
```

The request fields (`resource`, `scope`, `allowedOrigins`) are compared by value, so an inline object literal doesn't cause repeated calls. Signing out, switching user or changing the request drops the old grant immediately — a stale grant is never rendered — and `retry()` re-runs `getGrant` after an error.

`useHasScope(scope, { resource })` is a synchronous check against the current token store — it never fetches and is `false` while a scope is missing or expired. There is no expiry timer (CONTRACT §4.3): an expiry that doesn't change the store shows up on the next render caused by something else.

## Protect a route

`<RequireAuth>` renders its children when the session is authenticated. Otherwise it starts sign-in once, with `appState` set to the current same-origin path (or `returnTo`), and shows `fallback` inside a `role="status"` region. With React Router:

```tsx
import { RequireAuth } from "@sigilen/react";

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

## Organization administration

**Source build only:** the `0.1.0-alpha.1` release tarball exports only `@sigilen/react`. To use the `org-admin` entry, run `npm ci && npm run build` at the root of this checkout first. Then follow the [organization settings example](examples/organization-admin), which uses the local build.

`@sigilen/react/org-admin` has the parts of a settings page where an administrator of a customer organization manages it: profile, members, invitations, help for a member, roles, domains, single sign-on and provisioning status, sign-in security, log streams, audit log, agents and approvals. It needs no `SigilenProvider`.

```tsx
import { createOrganizationApi, DomainList, MemberList, OrganizationAdminProvider } from "@sigilen/react/org-admin";

const api = createOrganizationApi({ apiBase: "/api/organization" }); // your server's proxy

<OrganizationAdminProvider
  api={api}
  returnUrl="https://app.example/settings"
  onSignInRequired={(challenge) => startSignIn(challenge)}
>
  <MemberList />
  <DomainList />
</OrganizationAdminProvider>
```

**Where the tokens are.** The recommended way is a proxy on your own server, so that no token reaches the browser: see [examples/organization-admin](examples/organization-admin) and `@sigilen/auth/server`. Without a server, pass `createOrganizationApi({ issuer, auth })`, where `auth` is a client from `createAuthClient` that asks for the Organization API as its only resource.

| Part | Section |
| --- | --- |
| `OrganizationProfile` | `profile` |
| `MemberList`, `MemberDetail`, `MemberSupportMenu`, `InviteMember`, `InvitationList` | `members` |
| `RoleList` | `roles` |
| `DomainList` | `domains` |
| `SsoStatus` | `sso` |
| `ProvisioningStatus` | `scim` |
| `SecurityPolicy` | `security` |
| `LogStreams` | `log_streams` |
| `AuditLog` | `audit` |
| `AgentGrants` | `agents` |
| `ApprovalsInbox` | everyone sees what they may; a person who may approve decides |
| `ManageInPortalButton` | opens the hosted portal, at `section` when you give one |

- **What a person sees.** A part shows nothing, and asks nothing, when its section is closed to the person. It has no buttons when they may only look. `MemberSupportMenu` always offers its actions to a person who may manage members: whether the tenant allows them is known only when one is tried. This is a courtesy: the server decides every call. `useOrganizationAdmin()` returns the same facts for parts of your own.
- **Scopes.** Ask for the `org:*` scopes of the sections that you show. The buttons of `ApprovalsInbox` need `org:approvals:decide`, which Sigilen gives only to an administrator with full access. A person may change other administrators only when the sign-in asked for every section that is open to them, also one that you have no part for, such as `org:agents:*`.
- **A hidden profile.** Sigilen does not give `org:profile:read` when the tenant hides the profile. The other parts work all the same: the sections and the organization then come from the token, without the display name and the contacts, and changes to other administrators are not offered.
- **Another organization.** Every call names the organization on screen. When the person has signed in to another one since, for example in another tab, nothing is sent: the part says so and offers to show the current organization. A new `api`, or another organization in the answer, starts all parts again, and late answers are dropped. Keep your own state about members inside the provider, so that it goes too. `useOrganizationAdmin().api` is null until the organization is known.
- **No usable answer.** After a timeout or an answer that cannot be read, a change may have been made. The part says that and reads its list again.
- **A new sign-in.** `onSignInRequired` gets `{ acrValues, maxAge }` when the server wants a stronger or fresh sign-in, and `null` when the session has ended. Leave the page, or return a promise that resolves when a window of its own is done. The part then asks the person to repeat the change. It never repeats one by itself.
- **Approvals.** When a change needs a second administrator, the part says that nothing has changed yet. Once it is approved, the change is made again with exactly the same values, a secret included. The form keeps them, except the secret.
- **Secrets** are never shown here. Creating a provisioning token, resetting a second factor, and changing contacts or single sign-on open the hosted portal, which comes back to `returnUrl`. What the address says on the way back is only a hint: the parts read the data again.
- **Text.** English by default. Pass `text` to the provider, or to one part, with the keys of `ORGANIZATION_ADMIN_TEXT`. `locale` is for dates.
- **Look.** The package has no styles. Each part is a `<section data-sigilen-org>` with a class such as `sigilen-org-members`, plus your `className`; `headingLevel` sets its heading. Inside are `sigilen-org-title`, `-subtitle`, `-outcome` (`data-kind`), `-loading`, `-error`, `-form`, `-filter`, `-field`, `-list`, `-table`, `-actions`, `-record`, `-confirm`, `-button` (`data-danger`), `-link` and `-handoff`. States are in `data-status`. The example has [a stylesheet](examples/organization-admin/src/page/styles.css) to start from. Do not hide the empty live regions with `display: none`: screen readers then miss the first message.

## Develop

Node 22 or later.

```bash
npm install
npm test
npm run typecheck
npm run build
```
