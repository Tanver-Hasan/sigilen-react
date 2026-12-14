import { Link } from "react-router";
import { useAuth } from "@verifyx/react";

const FEATURES = [
  {
    title: "Instant transfers",
    body: "Move money between your accounts or to a saved payee. Every transfer is idempotent, so a retry never posts twice.",
  },
  {
    title: "Verified for sensitive actions",
    body: "Sending money asks for a recent second factor. The API enforces it — the app just knows how to ask.",
  },
  {
    title: "Your data stays yours",
    body: "Tokens never reach this page's code. Sign-in, proof-of-possession and refreshes all live inside VerifyX.",
  },
];

export function Landing() {
  const { status, isAuthenticated, pending, login, redirectError } = useAuth();
  return (
    <main className="landing">
      <header className="landing-top">
        <span className="brand">Harbor Bank</span>
        {isAuthenticated ? (
          <Link className="button" to="/app">
            Go to dashboard
          </Link>
        ) : (
          <button
            disabled={status === "loading" || pending === "login"}
            onClick={() => {
              void login();
            }}
          >
            {pending === "login" ? "Redirecting…" : "Sign in"}
          </button>
        )}
      </header>
      {redirectError !== null ? (
        <div className="banner" role="alert">
          Sign-in failed ({redirectError.code}).{" "}
          <button
            onClick={() => {
              void login();
            }}
          >
            Try again
          </button>
        </div>
      ) : null}
      <section className="hero">
        <h1>Banking that takes your sign-in seriously</h1>
        <p>
          A demo banking dashboard on VerifyX: DPoP-bound tokens, scope checks, and step-up authentication for the
          actions that matter.
        </p>
        {isAuthenticated ? (
          <Link className="button primary" to="/app">
            Open your dashboard
          </Link>
        ) : (
          <button
            className="primary"
            disabled={status === "loading" || pending === "login"}
            onClick={() => {
              void login();
            }}
          >
            Sign in to Harbor Bank
          </button>
        )}
      </section>
      <section className="features">
        {FEATURES.map((feature) => (
          <article className="panel feature" key={feature.title}>
            <h2>{feature.title}</h2>
            <p>{feature.body}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
