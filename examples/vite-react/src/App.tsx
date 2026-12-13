import { useState } from "react";
import { Link, Route, Routes } from "react-router";
import { useAuth, useGrant, useHasScope, useOrganization, RequireAuth } from "@verifyx/react";
import { readConfig } from "./config.js";

function Header() {
  const { status, isAuthenticated, pending, redirectError, error, login, logout } = useAuth();
  return (
    <header className="top">
      <span className="brand">VerifyX sample</span>
      {status === "loading" ? (
        <span role="status">Checking your session…</span>
      ) : isAuthenticated ? (
        <button
          onClick={() => {
            void logout({ returnTo: window.location.origin + "/" });
          }}
        >
          Sign out
        </button>
      ) : (
        <button
          disabled={pending === "login"}
          onClick={() => {
            void login();
          }}
        >
          {pending === "login" ? "Redirecting…" : "Sign in"}
        </button>
      )}
      {redirectError !== null ? (
        <p role="alert">
          Sign-in failed ({redirectError.code}).{" "}
          <button
            onClick={() => {
              void login();
            }}
          >
            Try again
          </button>
        </p>
      ) : null}
      {status === "anonymous" && error !== null ? <p role="alert">Your session ended ({error.code}).</p> : null}
    </header>
  );
}

function Home() {
  return (
    <main className="card">
      <h1>Public page</h1>
      <p>
        This sample signs you in with VerifyX, finishes the redirect, reads your organization from the token claims, checks a scope,
        calls an API through a grant handle and signs you out — without a token ever reaching this code.
      </p>
      <p>
        <Link to="/profile">Go to your profile →</Link>
      </p>
    </main>
  );
}

function ApiCall() {
  const configResult = readConfig();
  const config = configResult.ok ? configResult.config : null;
  const { status, grant, error, retry } = useGrant(config?.resource !== undefined ? { resource: config.resource } : {});
  const [reply, setReply] = useState<{ readonly status: number; readonly body: string } | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  if (config === null) return null;
  const callApi = () => {
    if (grant === null) return;
    setCallError(null);
    grant.fetch(config.apiUrl).then(
      async (response) => {
        setReply({ status: response.status, body: JSON.stringify(await response.json(), null, 2) });
      },
      (cause: unknown) => {
        setCallError(cause instanceof Error ? cause.message : String(cause));
      },
    );
  };
  return (
    <section>
      <h2>API call</h2>
      {status === "loading" ? <p role="status">Preparing the API grant…</p> : null}
      {status === "error" ? (
        <p role="alert">
          Could not get a grant: {error?.message}{" "}
          <button onClick={retry}>Retry</button>
        </p>
      ) : null}
      {status === "ready" ? (
        <button onClick={callApi}>Call API</button>
      ) : null}
      {callError !== null ? <p role="alert">The API call failed: {callError}</p> : null}
      {reply !== null ? (
        <div>
          <p>HTTP {reply.status}</p>
          <pre>{reply.body}</pre>
        </div>
      ) : null}
    </section>
  );
}

function Profile() {
  const { user, logout } = useAuth();
  const { status: orgStatus, organization } = useOrganization();
  const configResult = readConfig();
  const config = configResult.ok ? configResult.config : null;
  const hasScope = useHasScope(config?.scopeCheck ?? "profile", config?.resource !== undefined ? { resource: config.resource } : undefined);
  return (
    <main className="card">
      <h1>Your profile</h1>
      <dl>
        <dt>Name</dt>
        <dd>{user?.name ?? "—"}</dd>
        <dt>Email</dt>
        <dd>{user?.email ?? "—"}</dd>
        <dt>Subject</dt>
        <dd>{user?.sub ?? "—"}</dd>
      </dl>
      {orgStatus === "ready" && organization !== null ? (
        <p>
          Organization: {organization.name} ({organization.id}){organization.roles.length > 0 ? ` — roles: ${organization.roles.join(", ")}` : ""}
        </p>
      ) : null}
      <p>
        Has <code>{config?.scopeCheck ?? "profile"}</code>: {hasScope ? "yes" : "no"}
      </p>
      <ApiCall />
      <button
        onClick={() => {
          void logout({ returnTo: window.location.origin + "/" });
        }}
      >
        Sign out
      </button>
    </main>
  );
}

function NotFound() {
  return (
    <main className="card">
      <h1>Not found</h1>
      <p>
        <Link to="/">Back home</Link>
      </p>
    </main>
  );
}

export function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route
          path="/profile"
          element={
            <RequireAuth fallback={<p>Signing you in…</p>} errorFallback={(e) => <p>Sign-in failed: {e.code}</p>}>
              <Profile />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
