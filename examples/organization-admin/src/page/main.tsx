import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ORGANIZATION_PROXY_HEADER, type StepUpChallenge } from "@sigilen/auth";
import {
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
const LAST = "organization";

/** The sign-in leaves the page and comes back to it. No token is ever here. */
function signIn(organization: string, challenge: StepUpChallenge | null): void {
  sessionStorage.setItem(LAST, organization);
  const query = new URLSearchParams({ organization, return_to: location.pathname });
  if (challenge !== null) {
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

type Session = { readonly signedIn: boolean; readonly name: string | null };

function App() {
  const [session, setSession] = useState<Session | "loading" | "error">("loading");
  useEffect(() => {
    fetch("/session").then(async (response) => setSession(await response.json()), () => setSession("error"));
  }, []);
  if (session === "loading") return <p role="status">Loading</p>;
  if (session === "error") return <p role="alert">The app cannot be reached. Load the page again.</p>;
  return session.signedIn ? <Settings name={session.name} /> : <SignIn />;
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
        <input id="organization" name="organization" required maxLength={128} pattern="[\w.\-]+" defaultValue={sessionStorage.getItem(LAST) ?? ""} />
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}

function Settings({ name }: { readonly name: string | null }) {
  const [userId, setUserId] = useState<string | null>(null);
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
          onSignInRequired={(challenge) => signIn(sessionStorage.getItem(LAST) ?? "", challenge)}
        >
          <ManageInPortalButton />
          <OrganizationProfile />
          <ApprovalsInbox />
          <MemberList onSelect={(member) => setUserId(member.userId)} />
          {userId !== null ? (
            <>
              <MemberDetail userId={userId} onRemoved={() => setUserId(null)} />
              <MemberSupportMenu userId={userId} />
            </>
          ) : null}
          <InviteMember />
          <InvitationList />
          <RoleList />
          <DomainList />
          <SsoStatus />
          <ProvisioningStatus />
          <SecurityPolicy />
          <LogStreams />
          <AuditLog />
        </OrganizationAdminProvider>
      </main>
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
