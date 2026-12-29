import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ORGANIZATION_PROXY_HEADER, type StepUpChallenge } from "@sigilen/auth";
import {
  AgentGrants,
  ApprovalsInbox,
  AuditLog,
  createOrganizationApi,
  DomainList,
  InvitationList,
  InviteMember,
  LogStreams,
  ManageInPortalButton,
  MemberDetail,
  MemberList,
  MemberSupportMenu,
  OrganizationAdminProvider,
  OrganizationProfile,
  ProvisioningStatus,
  RoleList,
  SecurityPolicy,
  SsoStatus,
} from "@sigilen/react/org-admin";
import "./styles.css";

const api = createOrganizationApi({ apiBase: "/api/organization" });

/** The sign-in leaves the page and comes back to it. No token is ever here. */
function signIn(organization: string | null, challenge: StepUpChallenge | null): void {
  const query = new URLSearchParams({ return_to: location.pathname });
  if (challenge === null) {
    // Without an organization nobody can sign in: ask for it.
    if (organization === null) return location.assign("/");
    query.set("organization", organization);
  } else {
    // The server knows which organization the session is for.
    query.set("step_up", "1");
    if (challenge.acrValues !== undefined) query.set("acr_values", challenge.acrValues);
    if (challenge.maxAge !== undefined) query.set("max_age", String(challenge.maxAge));
  }
  location.assign(`/login?${query}`);
}

async function signOut(): Promise<void> {
  const response = await fetch("/logout", { method: "POST", headers: { [ORGANIZATION_PROXY_HEADER]: "1" } });
  const { url }: { url: string } = await response.json();
  location.assign(url);
}

type Session = { readonly signedIn: boolean; readonly name: string | null; readonly organization: string | null };

function App() {
  const [session, setSession] = useState<Session | "loading" | "error">("loading");
  useEffect(() => {
    fetch("/session").then(async (response) => setSession(await response.json()), () => setSession("error"));
  }, []);
  if (session === "loading") return <p role="status">Loading</p>;
  if (session === "error") return <p role="alert">The app cannot be reached. Load the page again.</p>;
  return session.signedIn ? <Settings name={session.name} organization={session.organization} /> : <SignIn />;
}

function SignIn() {
  return (
    <main className="narrow">
      <h1>Organization settings</h1>
      <p>Sign in as an administrator of your organization.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          signIn(String(new FormData(event.currentTarget).get("organization")).trim(), null);
        }}
      >
        <label htmlFor="organization">Organization</label>
        <input id="organization" name="organization" required maxLength={128} pattern="[\w.\-]+" />
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}

function Settings({ name, organization }: Omit<Session, "signedIn">) {
  return (
    <>
      <header>
        <h1>Organization settings</h1>
        <span>{name}</span>
        <button type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </header>
      <main>
        <OrganizationAdminProvider
          api={api}
          returnUrl={`${location.origin}/`}
          onSignInRequired={(challenge) => signIn(organization, challenge)}
        >
          <ManageInPortalButton />
          <OrganizationProfile />
          <ApprovalsInbox />
          <Members />
          <InviteMember />
          <InvitationList />
          <RoleList />
          <DomainList />
          <SsoStatus />
          <ProvisioningStatus />
          <SecurityPolicy />
          <LogStreams />
          <AgentGrants />
          <AuditLog />
        </OrganizationAdminProvider>
      </main>
    </>
  );
}

/** Inside the provider, so that the chosen member is forgotten when the organization changes. */
function Members() {
  const [userId, setUserId] = useState<string | null>(null);
  return (
    <>
      <MemberList onSelect={(member) => setUserId(member.userId)} />
      {userId !== null ? (
        <>
          <MemberDetail userId={userId} onRemoved={() => setUserId(null)} />
          <MemberSupportMenu userId={userId} />
        </>
      ) : null}
    </>
  );
}

const container = document.getElementById("root");
if (container === null) throw new Error("no #root element");
createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
