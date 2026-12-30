## Guard a route

Mount this component inside the [provider](Quickstart.md) at `/orders`. The guard starts sign-in for an anonymous visitor and waits if a callback is already being processed.

```tsx
import { RequireAuth } from "@sigilen/react";

export function OrdersRoute() {
  return (
    <RequireAuth
      returnTo="/orders"
      fallback={<p>Checking your session...</p>}
      errorFallback={() => <a href="/">Sign-in failed. Return home</a>}
    >
      <h1>Your orders</h1>
    </RequireAuth>
  );
}
```

Omit `returnTo` to use the current location. Only same-origin paths are accepted. If tenant policy requires an organization, add `loginOptions={{ organization: "org_example" }}`. The guard protects the UI only. Your backend must authorize every order read and mutation.

## Choose one callback owner

| Setup | Callback owner | Navigation |
| --- | --- | --- |
| No client router | `SigilenProvider` | Replaces history with a sanitized local path |
| React Router | `SigilenProvider` inside the router | Supply `onRedirect` and navigate with replacement |
| Dedicated callback page | `useHandleRedirect()` with `handleRedirect={false}` on the provider | Your page handles `loading`, `done` and `error`, and navigates after success |

For a router, pass the router's navigate function into this helper. It replaces the callback URL rather than leaving a spent authorization code in the back stack.

```tsx
import type { ReactNode } from "react";
import { safeReturnTo, type AuthClient } from "@sigilen/auth";
import { SigilenProvider } from "@sigilen/react";

type Props = {
  client: AuthClient;
  navigate: (path: string, options: { replace: boolean }) => void;
  children: ReactNode;
};

export function RoutedAuth({ client, navigate, children }: Props) {
  return (
    <SigilenProvider client={client}
      onRedirect={({ appState }) => navigate(safeReturnTo(appState), { replace: true })}>
      {children}
    </SigilenProvider>
  );
}
```

Configure your web server to return the SPA entry for direct navigation to the callback and protected paths. Do not put a dedicated callback route behind its own sign-in guard. Show a recovery action on failure instead of calling `login()` again automatically.
