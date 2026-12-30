Register a public SPA client with authorization code + S256 PKCE. For a Vite app on port 5173, register `http://localhost:5173/` for both callback and post-logout return. Allow `openid profile email`. A public SPA does not need a client secret.

**Check issuer CORS before signing in.** A standalone app needs its exact origin (`http://localhost:5173` in development) allowed on discovery, JWKS, the token endpoint and other endpoints it calls from the browser. Registering the redirect URI alone does not grant browser access. If discovery or JWKS is blocked locally, try the [Harbor Bank sample](Sample-and-troubleshooting.md). Its Vite proxy covers only discovery and signing keys during development; production must allow direct browser requests.

In a React 18.2 or 19 project, install the two peers in the same command:

```sh
npm install \
  https://github.com/Tanver-Hasan/sigilen-js/releases/download/v0.1.0-alpha.2/sigilen-auth-0.1.0-alpha.2.tgz \
  https://github.com/Tanver-Hasan/sigilen-react/releases/download/v0.1.0-alpha.1/sigilen-react-0.1.0-alpha.1.tgz
```

Replace the issuer and public client ID in your browser entry. Create the client outside the render cycle.

```tsx
import { useState } from "react";
import { createAuthClient } from "@sigilen/auth";
import { SigilenProvider, useAuth } from "@sigilen/react";

const redirectUri = "http://localhost:5173/";
const client = createAuthClient({
  issuer: "https://acme.sigilen.example",
  clientId: "<client-id>",
  redirectUri,
  scope: "openid profile email",
});

function AccountMenu() {
  const { isLoading, redirecting, redirectError, isAuthenticated, user, login, logout, pending } = useAuth();
  const [failed, setFailed] = useState(false);
  if (isLoading || redirecting) return <p role="status">Checking sign-in...</p>;
  async function toggle() {
    setFailed(false);
    try {
      if (isAuthenticated) await logout({ returnTo: redirectUri });
      else await login({ appState: "/" });
    } catch {
      setFailed(true);
    }
  }
  return (
    <section>
      {(failed || redirectError) && <p role="alert">Could not complete sign-in or sign-out.</p>}
      {isAuthenticated && <p>Hello, {user?.name ?? user?.sub ?? "there"}</p>}
      <button disabled={pending !== null} onClick={toggle}>
        {isAuthenticated ? "Sign out" : "Sign in"}
      </button>
    </section>
  );
}

export default function App() {
  return <SigilenProvider client={client}><AccountMenu /></SigilenProvider>;
}
```

Mount `App` at the registered callback path. Click **Sign in**, complete hosted sign-in and verify the greeting. Click **Sign out** to return to a signed-out menu. The provider finishes callbacks by default; do not add a second exchange in `useEffect`.

The provider unsubscribes on unmount without destroying the client. Dispose of the client only when the app no longer needs it. For protected routes see [Routes and callbacks](Routes-and-callbacks.md).
