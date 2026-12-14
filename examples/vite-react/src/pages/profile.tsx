import { useState } from "react";
import { useAuth, useAuthClient, useOrganization } from "@verifyx/react";

export function Profile() {
  const { user } = useAuth();
  const client = useAuthClient();
  const { status: orgStatus, organization } = useOrganization();
  const [copied, setCopied] = useState(false);
  const sub = user?.sub ?? "";
  const shortSub = sub.length > 12 ? `${sub.slice(0, 8)}…${sub.slice(-4)}` : sub;

  const copySub = () => {
    void navigator.clipboard?.writeText(sub).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="page narrow">
      <h1>Profile</h1>
      <div className="panel">
        <dl className="receipt">
          <dt>Name</dt>
          <dd>{user?.name ?? "—"}</dd>
          <dt>Email</dt>
          <dd>{user?.email ?? "—"}</dd>
          <dt>Subject</dt>
          <dd>
            <code>{shortSub}</code>{" "}
            <button onClick={copySub}>{copied ? "Copied" : "Copy"}</button>
          </dd>
          <dt>Organization</dt>
          <dd>
            {orgStatus === "ready" && organization !== null
              ? `${organization.name}${organization.roles.length > 0 ? ` — ${organization.roles.join(", ")}` : ""}`
              : "—"}
          </dd>
        </dl>
        <a href={client.account.hostedUrl("profile")}>Manage your profile ↗</a>
      </div>
    </div>
  );
}
