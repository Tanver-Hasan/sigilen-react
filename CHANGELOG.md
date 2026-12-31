# Changelog

## Unreleased

- #40: include the security policy, install both entry points in clean React consumers and require contract parity before releasing.

- New entry `@sigilen/react/org-admin`: the parts of an organization settings page (profile, members, invitations, help for a member, roles, domains, single sign-on and provisioning status, sign-in security, log streams, audit log, agents, approvals and a button to the hosted portal), with `OrganizationAdminProvider` and `useOrganizationAdmin`. It needs `@sigilen/auth` 0.1.0-alpha.2 or later. The parts start again when the organization changes, and say so when a change was refused for that reason or when its result is not known.
- `examples/organization-admin`: these parts behind the application's own server, with no token in the browser, and a production server for the finished page.

## 0.1.0-alpha.1

- The package is renamed from `@verifyx/react` to `@sigilen/react` (the alpha.0 tarball was `verifyx-react-0.1.0-alpha.0.tgz`; this one is `sigilen-react-0.1.0-alpha.1.tgz`), and it now builds against `@sigilen/auth` 0.1.0-alpha.1.
- A provider remounted while a callback redemption is in flight keeps `redirecting` true through `pendingRedemption` and delivers `onRedirect`/`redirectError` exactly once via `claimRedemption`.
- `useOrganization()` resolves the organization claims for an authenticated session that has no ID token (`user` is null), keying the read on the snapshot.
- The `examples/vite-react` sample is now Harbor Bank, a banking dashboard against `examples/demo-api`: guarded `/app/*` routes, cross-origin grant calls with DPoP, `transfers:write` scope gating, RFC 9470 step-up with a sessionStorage draft resume, organization badge and hosted account links.
- `examples/demo-api`: a node:http resource server for the sample — JWT access-token verification against the issuer JWKS (`at+JWT`), DPoP proof binding (`htm`/`htu`/`ath`/thumbprint/`jti` replay), scope checks, an AAL2 step-up challenge on transfers, per-`sub` seeded banking data and idempotent `POST /v1/transfers`.
- Configurable scope names: the demo API takes `READ_SCOPE`/`TRANSFER_SCOPE` env vars (and `createApi` options), and the sample reads `VITE_BANK_READ_SCOPE`/`VITE_BANK_TRANSFER_SCOPE`, so Harbor Bank can run against the seeded Northwind API (`orders:read`/`orders:write`).

## 0.1.0-alpha.0

- Package scaffold: toolchain, CI, and a `"use client"` entry that exports nothing yet.
- `SigilenProvider`, `useSession`, `useAuth` and `useAuthClient`: an app-owned client in context, the session snapshot through `useSyncExternalStore`, and login/logout/step-up actions with per-hook `pending`.
- The provider finishes the sign-in redirect once per callback URL, with `onRedirect` and `handleRedirect={false}` + `useHandleRedirect` for app-owned callback routes; unpublishable rejections surface as `useAuth().redirectError`.
- `useGrant({ resource, scope, allowedOrigins })` wraps `client.getGrant` with idle/loading/ready/error plus `retry()`, and `useHasScope` checks scopes synchronously with no fetch.
- `<RequireAuth>` guards a route: renders children when authenticated, starts sign-in once with a same-origin `appState`, and surfaces redirect/login errors through `errorFallback` without looping.
- `useOrganization()` reads `{ id, name, roles }` from the token claims once per signed-in user; `login`/`loginWithPopup`/`stepUp` pass every typed core option field through unchanged (C-09, C-16).
- `examples/vite-react`: a runnable Vite + React Router sample covering sign-in, the callback, an API call through a grant handle, a scope check, the organization claims and sign-out, tested against a mocked `@sigilen/auth`.
