import { useAuth, useAuthClient } from "@sigilen/react";
import { useBankApi } from "../api/use-bank-api.js";
import { useApiQuery } from "../api/use-api-query.js";
import { mePayload } from "../api/types.js";
import { formatUnixSeconds } from "../format.js";
import { ErrorPanel, Spinner } from "../ui.js";

function assurance(acr: string | null): string {
  switch (acr) {
    case "urn:sigilen:aal:2":
      return "Multi-factor (AAL2)";
    case "urn:sigilen:aal:2:phr":
      return "Phishing-resistant (AAL2)";
    case "urn:sigilen:aal:3":
      return "Hardware key (AAL3)";
    case "urn:sigilen:aal:1":
    default:
      return "Password only (AAL1)";
  }
}

export function Security() {
  const { stepUp, logout, pending } = useAuth();
  const client = useAuthClient();
  const api = useBankApi();
  const me = useApiQuery("me", (signal) => api.call("/v1/me", mePayload, { signal }));

  const links: { page: "security" | "passkey" | "sessions" | "password"; label: string }[] = [
    { page: "security", label: "Security settings" },
    { page: "passkey", label: "Add a passkey" },
    { page: "sessions", label: "Active sessions" },
    { page: "password", label: "Change password" },
  ];

  return (
    <div className="page narrow">
      <h1>Security</h1>
      {me.status === "error" ? <ErrorPanel message={me.error.message} onRetry={me.reload} /> : null}
      {me.status === "loading" ? <Spinner label="Loading session details" /> : null}
      {me.status === "ready" ? (
        <div className="panel">
          <dl className="receipt">
            <dt>Sign-in strength</dt>
            <dd>{assurance(me.data.acr)}</dd>
            <dt>Last verified</dt>
            <dd>{me.data.authTime !== null ? formatUnixSeconds(me.data.authTime) : "—"}</dd>
            <dt>API binding</dt>
            <dd>{me.data.bound ? "DPoP-bound" : "Bearer"}</dd>
          </dl>
          <button
            className="primary"
            disabled={pending === "stepUp"}
            onClick={() => {
              void stepUp({ acrValues: "urn:sigilen:aal:2", maxAge: 300, appState: "/app/security" });
            }}
          >
            {pending === "stepUp" ? "Redirecting…" : "Verify now"}
          </button>
        </div>
      ) : null}
      <div className="panel">
        <h2>Account security</h2>
        <ul className="link-list">
          {links.map((link) => (
            <li key={link.page}>
              <a href={client.account.hostedUrl(link.page)}>{link.label} ↗</a>
            </li>
          ))}
        </ul>
      </div>
      <button
        disabled={pending === "logout"}
        onClick={() => {
          void logout({ returnTo: window.location.origin + "/" });
        }}
      >
        {pending === "logout" ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
