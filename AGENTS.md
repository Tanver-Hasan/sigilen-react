# AGENTS.md — Sigilen React SDK

Instructions for any coding agent (Cursor, Claude Code, Codex, Copilot) working in this repository. Read this file and [CONTRACT.md](./CONTRACT.md) before editing anything. CONTRACT.md is the protocol and security rulebook every Sigilen SDK shares. This file is how to work here.

## This repository

| | |
| --- | --- |
| SDK | React bindings for `@sigilen/auth` (`Tanver-Hasan/sigilen-js`): provider, hooks and route guard |
| Status | Pre-release. The package, toolchain, CI and the `examples/vite-react` sample exist (#5, #10). |
| Source | `src/`. Tests: `src/**/*.test.ts(x)`, Vitest + React Testing Library + jsdom. |
| Samples | `examples/vite-react` (Vite + React Router). `examples/organization-admin` (organization settings behind a Node.js server). Add Next.js only when an issue asks for it. |
| Design | [DESIGN.md](./DESIGN.md): the decisions behind this SDK and what other SDKs do. Read it before changing behavior, and update it when a decision changes. |
| Verify | `npm test` · `npm run typecheck` · `npm run build` · `npm run build --prefix examples/vite-react` |

## One repository per SDK

Each Sigilen SDK has its own repository, samples, CI, issues and releases:

| Repository | SDK |
| --- | --- |
| `Tanver-Hasan/sigilen-js` | Browser core `@sigilen/auth`. Holds the canonical CONTRACT.md. |
| `Tanver-Hasan/sigilen-react` | React adapter on `@sigilen/auth` |
| `Tanver-Hasan/sigilen-android` | Kotlin SDK |
| `Tanver-Hasan/sigilen-ios` | Swift package |

- `CONTRACT.md` here is an **exact copy** of the one in `sigilen-js`. Don't edit it here. Change it in `sigilen-js` in its own PR, then copy it into every SDK repository.
- Never copy another SDK's source. An adapter depends on the core as a package.

## Before you edit

1. **Work from an issue.** No issue means ask for one. If the issue says **Blocked by #N**, stop unless #N is merged.
2. Branch from an up-to-date `main`: `fix/<slug>`, `feat/<slug>` or `docs/<slug>`. Use a separate worktree or clone per task, so parallel agents don't overwrite each other.
3. Read the code you will change and find every caller. Update all callers in the same PR.
4. Find the CONTRACT.md scenarios (`C-xx`) the change touches (see **Scenarios for this repository** below). Those are your tests.

## How to work

- **Test first.** Write the failing test, named with its scenario ID (for example `C-34 keeps the session on invalid_target`), run it, and see it fail. Then fix. A bug fix ships with a test that fails without it.
- **One concern per PR.** No drive-by refactors, renames or formatting. Note anything else you notice under **Follow-ups** in the PR.
- **Keep the public API stable** unless the issue says otherwise. Document any change in README and CHANGELOG.
- **Fail closed.** An unexpected response, a missing claim or an unknown state is an error with a CONTRACT §10 code. It is never treated as success and never silently ignored. No empty `catch`.
- **Never weaken a test to make it pass:** no deleting it, no skipping it, no looser assertion, no swallowed error. If a test is wrong, say so in the PR and fix it as its own change.
- Every network call has a timeout and doesn't follow redirects while carrying a token or credential.
- Docs: when behavior changes, update the README (and DESIGN.md if a decision changed) in the same PR.

## Hard stops: ask the owner first

- Any runtime dependency not listed under **Platform** below.
- Choosing or changing a signing or hashing algorithm, a key type or a crypto library, or writing JWS/JWT crypto by hand.
- Changing CONTRACT.md in this repository.
- Publishing a package, tagging a release, or changing repository settings or secrets.
- Committing to `main` directly, force-pushing a shared branch, or merging your own PR.

## Write as if this repository were public

The SDKs are private for now and will be open-sourced. Everything committed, and every issue and PR, must be safe to publish:
- Don't paste private Sigilen server code, internal file paths, tenant names, real client ids, tokens or customer data into code, tests, issues or PRs.
- Tests use a fake issuer (`https://acme.sigilen.example`). Samples use placeholders (`https://<tenant>.sigilen.example`, `<client-id>`) from a git-ignored local config.
- Security issues are ordinary issues with the `security` label while the repository is private. Review them before it goes public.

## Samples

Every SDK ships at least one runnable sample in this repository (paths below). A sample:
- Shows sign-in, the signed-in user, one API call through a grant handle, a scope check and sign-out, plus the loading, signed-out and error states.
- Never renders, logs or stores a token itself; it goes through the SDK.
- Builds in CI on every PR. A change to the public API updates the samples in the same PR.
- Has a README: how to register a public client in Sigilen (redirect URI, scopes, optional API resource) and how to run it.

## Platform: React

**Dependencies.** `@sigilen/auth` and `react` are **peer dependencies** (`@sigilen/auth` `^0.1.0-alpha.2`, React 18 and 19). Until `@sigilen/auth` is on npm, it is also a dev dependency on the sigilen-js GitHub Release tarball. Dev only: TypeScript, Vite, Vitest, React Testing Library, jsdom, `@types/react`. Nothing else at runtime.

**Rules**
- **No protocol logic** (CONTRACT §2.9). Discovery, PKCE, token checks, refresh, storage and locking belong to `@sigilen/auth`. If the adapter needs a behavior the core lacks, file an issue in `sigilen-js` and wait for it.
- State comes from `useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot)`. No second cache, and no `useState` copy of the session.
- The provider takes only a client created by the app (`createAuthClient`). It never puts tokens in context or state. Hooks return the snapshot and **grant handles**, never token strings.
- `useAuth()` exposes the snapshot plus `login`, `loginWithPopup`, `logout` and `stepUp`. `useGrant({ resource, scope })` wraps `getGrant` with loading and error states. `<RequireAuth>` guards a route and starts sign-in, passing the current path as a same-origin `appState`.
- The provider calls `handleRedirect` once when the page is a callback (or `useHandleRedirect` does, with `handleRedirect={false}`), then navigates to `safeReturnTo(appState)` from the core. Strict Mode runs effects twice; the core shares one redemption for concurrent calls on the same callback URL (Tanver-Hasan/sigilen-js#31), and the provider still guards against calling it twice.
- Server rendering and React Server Components: the provider is a client component. A server render shows `loading` and no user (C-71).
- The client is app-owned: the provider never creates one and never destroys it on unmount (C-51).
- Accessibility: guards and sample screens announce loading and errors (WCAG 2.1 AA).

## Scenarios for this repository

The protocol scenarios are tested in `sigilen-js`. Don't re-test them here. This repository proves the adapter keeps them:
- **C-43:** `useHasScope` is false while expired or missing, and doesn't fetch.
- **C-51:** unmount removes the provider's subscriptions and never destroys the app's client.
- **C-60:** no token in context, state, props, errors or DOM. Assert it in tests by searching the rendered output for the test token.
- **C-71:** a server render shows `loading` with no user, and hydration has no mismatch.
- **C-07:** `<RequireAuth>` only passes same-origin paths as `appState`.
- Sample: sign-in, callback, API call, sign-out run end to end against a mocked `@sigilen/auth` in CI.

## Definition of done

A PR is ready only when every box is true. The PR template repeats this list.

- [ ] Linked issue; its blockers are merged.
- [ ] Failing test first; test names carry the `C-xx` IDs; the PR lists the IDs covered.
- [ ] The **Verify** commands pass, with the output pasted in the PR. Anything that can only run in CI (for example on a macOS runner) is named under **Not verified** and is green in CI.
- [ ] No token, code, verifier or key in logs, errors, state or test snapshots (C-60).
- [ ] Samples still build, and are updated if the public API changed.
- [ ] README, DESIGN.md and CHANGELOG updated if behavior, a decision or the API changed.
- [ ] No unlisted runtime dependency; no change to CONTRACT.md.
- [ ] PR body sections: **Changed** (each file, why) · **Verified** (commands and results) · **Not verified** (and why) · **Follow-ups**.
