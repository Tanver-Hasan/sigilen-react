# @verifyx/react

React bindings for [`@verifyx/auth`](https://github.com/Tanver-Hasan/verifyx-js): a provider, hooks and a route guard. The protocol, token handling and security rules live in the core and in [CONTRACT.md](./CONTRACT.md); this package adds no protocol logic.

## Status

Pre-release. The provider and session hooks are available; grant hooks and route guards are still to come.

## Install

`@verifyx/auth` is a peer dependency and is not on npm yet; install it from the GitHub Release tarball. This package is not released yet either.

```bash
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

## Develop

Node 22 or later.

```bash
npm install
npm test
npm run typecheck
npm run build
```
