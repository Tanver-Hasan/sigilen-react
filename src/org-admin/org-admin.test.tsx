import assert from "node:assert/strict";
import { AuthError, OrganizationApiError, type OrganizationApi, type OrganizationOverview, type OrganizationSection } from "@sigilen/auth";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, it, vi } from "vitest";
import { ADA, createFakeOrganizationApi, OVERVIEW } from "../test-utils/fake-organization-api.js";
import {
  ApprovalsInbox,
  AuditLog,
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
  useOrganizationAdmin,
  type OrganizationAdminProviderProps,
} from "./index.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const RETURN_URL = "https://app.example/settings";
const STEP_UP = { acrValues: "urn:sigilen:aal2", maxAge: 300 };

function mount(children: ReactNode, overrides: Partial<OrganizationApi> = {}, props: Partial<OrganizationAdminProviderProps> = {}) {
  const { api, calls } = createFakeOrganizationApi(overrides);
  const view = render(
    <OrganizationAdminProvider api={api} onSignInRequired={() => {}} returnUrl={RETURN_URL} locale="en-GB" {...props}>
      {children}
    </OrganizationAdminProvider>,
  );
  const named = (name: keyof OrganizationApi) => calls.filter((call) => call.name === name).map(({ args }) => args);
  return { ...view, calls, named };
}

const withSections = (sections: OrganizationOverview["sections"], fullAdmin = false): Partial<OrganizationApi> => ({
  getOverview: async () => ({ ...OVERVIEW, sections, fullAdmin }),
});
const failsWith = (code: string, status: number, options: Partial<ConstructorParameters<typeof OrganizationApiError>[1]> = {}) => {
  const error = new OrganizationApiError(code, { description: "words of the server", status, ...options });
  return () => Promise.reject(error);
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** The live region that says it was there before: a region that arrives together with its text is often not read out. */
const said = async (role: "status" | "alert", text: string | RegExp) => {
  const node = await screen.findByText(text);
  assert.ok(node.closest(`[role=${role}]`), `"${String(text)}" is not in a region with role ${role}`);
};

const PARTS: readonly (readonly [string, ReactNode, OrganizationSection, string])[] = [
  ["OrganizationProfile", <OrganizationProfile />, "profile", "Organization"],
  ["MemberList", <MemberList />, "members", "Members"],
  ["MemberDetail", <MemberDetail userId="u1" />, "members", "ada@acme.example"],
  ["MemberSupportMenu", <MemberSupportMenu userId="u1" />, "members", "Help this member"],
  ["InviteMember", <InviteMember />, "members", "Invite someone"],
  ["InvitationList", <InvitationList />, "members", "Invitations"],
  ["RoleList", <RoleList />, "roles", "Roles"],
  ["DomainList", <DomainList />, "domains", "Domains"],
  ["SsoStatus", <SsoStatus />, "sso", "Single sign-on"],
  ["ProvisioningStatus", <ProvisioningStatus />, "scim", "Directory provisioning"],
  ["SecurityPolicy", <SecurityPolicy />, "security", "Sign-in security"],
  ["LogStreams", <LogStreams />, "log_streams", "Log streams"],
  ["AuditLog", <AuditLog />, "audit", "Audit log"],
];

describe("every part", () => {
  for (const [name, part, section, title] of PARTS) {
    it(`${name}: a labelled region with its content`, async () => {
      mount(<StrictMode>{part}</StrictMode>);
      await screen.findByRole("region", { name: title });
      await waitFor(() => assert.equal(screen.getByRole("region").getAttribute("aria-busy"), "false"));
      assert.ok(screen.queryByText("Loading") === null);
      assert.equal(screen.queryAllByRole("alert").every((node) => node.textContent === ""), true);
    });

    it(`${name}: shows and asks nothing when ${section} is closed`, async () => {
      const sections = Object.fromEntries(Object.entries(OVERVIEW.sections).filter(([key]) => key !== section));
      const { calls } = mount(
        <>
          {part}
          <Ready />
        </>,
        withSections(sections),
      );
      await screen.findByText("ready");
      assert.ok(screen.queryByRole("region") === null);
      assert.deepEqual(calls.map((call) => call.name), ["getOverview"]);
    });

    it(`${name}: offers no change to a person who may only look`, async () => {
      mount(
        <>
          {part}
          <Ready />
        </>,
        withSections({ [section]: "view" }),
      );
      await screen.findByText("ready");
      await waitFor(() => assert.ok(screen.queryByText("Loading") === null));
      const allowed = new Set(["Show", "Download as JSON"]);
      for (const node of screen.queryAllByRole("button")) assert.ok(allowed.has(node.textContent ?? ""), `offers ${node.textContent}`);
    });
  }

  it("every control has a name", async () => {
    mount(PARTS.map(([name, part]) => <div key={name}>{part}</div>));
    await screen.findByRole("region", { name: "ada@acme.example" });
    await waitFor(() => assert.ok(screen.queryByText("Loading") === null));
    for (const role of ["button", "textbox", "combobox", "checkbox", "searchbox"] as const) {
      const all = screen.getAllByRole(role);
      assert.equal(screen.getAllByRole(role, { name: /\S/ }).length, all.length, role);
    }
    const ids = Array.from(document.querySelectorAll("[id]"), ({ id }) => id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

function Ready() {
  return <p>{useOrganizationAdmin().status}</p>;
}

describe("the provider", () => {
  it("C-71 a server render shows loading and asks nothing", () => {
    const { api, calls } = createFakeOrganizationApi();
    const html = renderToString(
      <OrganizationAdminProvider api={api} onSignInRequired={() => {}} returnUrl={RETURN_URL}>
        <MemberList />
      </OrganizationAdminProvider>,
    );
    assert.match(html, /Loading/);
    assert.equal(calls.length, 0);
  });

  it("says once that the organization cannot be read, and tries again", async () => {
    let up = false;
    mount(
      <>
        <MemberList />
        <DomainList />
      </>,
      { getOverview: async () => (up ? OVERVIEW : Promise.reject(new AuthError("network_error", "x"))) },
    );
    await screen.findByText("The service cannot be reached. Try again shortly.");
    assert.equal(screen.getAllByRole("alert").length, 1);
    up = true;
    click("Try again");
    await screen.findByRole("region", { name: "Members" });
    await waitFor(() => assert.ok(screen.queryByText(/cannot be reached/) === null));
  });

  it("useOrganizationAdmin tells the application what is open", async () => {
    function Mine() {
      const { status, organization, access } = useOrganizationAdmin();
      return <p>{`${status} ${organization?.displayName} ${access("sso")} ${access("members")}`}</p>;
    }
    mount(<Mine />, withSections({ sso: "view" }));
    await screen.findByText("ready Acme view null");
  });

  it("a part outside the provider says so", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    assert.throws(() => render(<MemberList />), /OrganizationAdminProvider/);
  });

  it("takes sentences of the application, the part's own before the provider's", async () => {
    mount(
      <>
        <RoleList text={{ "roles.empty": "Rien ici" }} />
        <DomainList />
      </>,
      { listRoles: async () => [], listDomains: async () => [] },
      { text: { "roles.empty": "Keine Rollen", "domains.empty": "Keine Domains", "roles.title": "Rollen" } },
    );
    await screen.findByText("Rien ici");
    await screen.findByText("Keine Domains");
    screen.getByRole("region", { name: "Rollen" });
    screen.getByRole("button", { name: "Create role" });
  });

  it("takes a class name and a heading level", async () => {
    mount(<OrganizationProfile className="card" headingLevel={3} />);
    const region = await screen.findByRole("region", { name: "Organization" });
    assert.equal(region.className, "sigilen-org-profile card");
    screen.getByRole("heading", { level: 3, name: "Organization" });
    screen.getByRole("heading", { level: 4, name: "Contacts" });
  });
});

describe("reading", () => {
  it("shows an error in our words with the reference, and tries again", async () => {
    let up = false;
    const refuse = failsWith("temporarily_unavailable", 503, { requestId: "req_9" });
    mount(<DomainList />, { listDomains: async () => (up ? [] : refuse()) });
    await said("alert", "The service cannot be reached. Try again shortly. Reference: req_9");
    assert.ok(screen.queryByText(/words of the server/) === null);
    up = true;
    click("Try again");
    await screen.findByText("There are no domains yet.");
  });

  it("searches, filters and goes on page by page", async () => {
    const { named } = mount(<MemberList />, {
      listMembers: async ({ cursor } = {}) =>
        cursor === undefined
          ? { members: [ADA], nextCursor: "c2" }
          : { members: [{ ...ADA, userId: "u2", email: "bo@acme.example", status: "inactive" }], nextCursor: null },
    });
    await screen.findByText("ada@acme.example");
    click("Show more");
    await screen.findByText("bo@acme.example");
    screen.getByText("ada@acme.example");
    assert.ok(screen.queryByRole("button", { name: "Show more" }) === null);
    type("Search members", " ada ");
    type("Status", "inactive");
    click("Show");
    await waitFor(() => assert.deepEqual(named("listMembers").at(-1), [{ search: "ada", status: "inactive" }]));
  });

  it("drops the answer to an older question", async () => {
    const answers: ((members: readonly (typeof ADA)[]) => void)[] = [];
    mount(<MemberList />, {
      listMembers: () => new Promise((resolve) => answers.push((members) => resolve({ members, nextCursor: null }))),
    });
    await waitFor(() => assert.equal(answers.length, 1));
    await act(async () => answers[0]?.([]));
    type("Search members", "a");
    click("Show");
    await waitFor(() => assert.equal(answers.length, 2));
    cleanup();
    await act(async () => answers[1]?.([ADA]));
    assert.ok(screen.queryByText("ada@acme.example") === null);
  });

  it("hands a chosen member to the application", async () => {
    const chosen = vi.fn();
    mount(<MemberList onSelect={chosen} />);
    fireEvent.click(await button("ada@acme.example"));
    assert.deepEqual(chosen.mock.calls, [[ADA]]);
  });
});

describe("a change", () => {
  const claim = async () => {
    await button("Add domain");
    type("Domain", "new.example");
    click("Add domain");
  };

  it("says that it was made, clears the form and reads the list again", async () => {
    const { named } = mount(<DomainList />);
    await claim();
    await said("status", "Domain added. Publish its TXT record, then check it.");
    assert.deepEqual(named("claimDomain"), [["new.example"]]);
    await waitFor(() => assert.equal(named("listDomains").length, 2));
    assert.equal(screen.getByLabelText<HTMLInputElement>("Domain").value, "");
  });

  it("runs once however often the button is pressed, and the button keeps its focus", async () => {
    let finish = () => {};
    const { named } = mount(<DomainList />, {
      claimDomain: () => new Promise((_resolve, reject) => (finish = () => reject(new AuthError("network_error", "x")))),
    });
    const submit = await button("Add domain");
    submit.focus();
    await claim();
    click("Add domain");
    const form = submit.closest("form");
    assert.ok(form);
    fireEvent.submit(form);
    assert.equal(submit.getAttribute("aria-disabled"), "true");
    assert.ok(document.activeElement === submit);
    await act(async () => finish());
    assert.equal(named("claimDomain").length, 1);
    await said("alert", "The service cannot be reached. Try again shortly.");
  });

  it("202: says that nothing has changed yet, and the inbox reads again", async () => {
    const { named } = mount(
      <>
        <DomainList />
        <ApprovalsInbox />
      </>,
      { claimDomain: async () => ({ status: "approval_required", approvalId: "a2" }) },
    );
    await screen.findByText("Claim a domain");
    await claim();
    await said("status", /^Sent for approval\. Nothing has been changed yet\./);
    await waitFor(() => assert.equal(named("listApprovals").length, 2));
    assert.equal(named("listDomains").length, 1);
  });

  it("401 step-up: hands over the challenge and never repeats the change by itself", async () => {
    let done = () => {};
    const onSignInRequired = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
    const { named } = mount(
      <DomainList />,
      { claimDomain: failsWith("insufficient_user_authentication", 401, { challenge: STEP_UP }) },
      { onSignInRequired },
    );
    await claim();
    await said("status", "Confirm that it is you to go on. Nothing has been changed yet.");
    assert.equal(onSignInRequired.mock.calls.length, 0);
    click("Confirm it is you");
    assert.deepEqual(onSignInRequired.mock.calls, [[STEP_UP]]);
    await act(async () => done());
    await said("status", "Thank you. Nothing has been changed yet. Repeat the action you started.");
    assert.equal(named("claimDomain").length, 1);
    assert.equal(screen.getByLabelText<HTMLInputElement>("Domain").value, "new.example");
  });

  it("a sign-in that leaves the page says nothing more", async () => {
    mount(<DomainList />, { claimDomain: failsWith("insufficient_user_authentication", 401, { challenge: STEP_UP }) });
    await claim();
    fireEvent.click(await button("Confirm it is you"));
    await act(async () => {});
    assert.ok(screen.queryByText(/^Thank you/) === null);
  });

  it("an ended session asks for a sign-in without a challenge", async () => {
    const onSignInRequired = vi.fn();
    mount(<DomainList />, { listDomains: failsWith("login_required", 401) }, { onSignInRequired });
    await said("alert", "Your session has ended. Sign in again.");
    click("Sign in");
    assert.deepEqual(onSignInRequired.mock.calls, [[null]]);
  });

  it("hosted_handoff_required: offers the portal at the section the server names", async () => {
    const navigate = vi.fn();
    const { named, container } = mount(
      <DomainList />,
      { claimDomain: failsWith("hosted_handoff_required", 403, { handoffSection: "members" }) },
      { navigate },
    );
    await claim();
    await said("status", "This is done in the admin portal.");
    click("Open the admin portal");
    await waitFor(() => assert.equal(navigate.mock.calls.length, 1));
    assert.deepEqual(named("createHandoff"), [[{ section: "members", returnUrl: RETURN_URL }]]);
    assert.doesNotMatch(container.innerHTML, /orgph_/);
  });

  it("a refusal is told by its reason, before its code", async () => {
    mount(<RoleList />, { deleteRole: failsWith("access_denied", 409, { reason: "role_in_use" }) });
    fireEvent.click(await button("Delete role Editor"));
    click("Delete");
    await said("alert", "Members hold this role, and you may not take it away. Ask the application's administrator.");
  });
});

describe("asking before a change", () => {
  it("Cancel has the focus, and Escape goes back to the button without a change", async () => {
    const { named } = mount(<DomainList />);
    fireEvent.click(await button("Remove domain acme.example"));
    screen.getByRole("group", { name: "Remove acme.example?" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    assert.ok(document.activeElement === cancel);
    fireEvent.keyDown(cancel, { key: "Escape" });
    assert.ok(document.activeElement === screen.getByRole("button", { name: "Remove domain acme.example" }));
    assert.equal(named("removeDomain").length, 0);
  });

  it("the focus goes to the title when the row is gone", async () => {
    let domains = [{ id: "d1", domain: "acme.example", status: "verified", txtRecord: { name: "n", value: "v" }, verifiedAt: 1 }];
    mount(<DomainList />, {
      listDomains: async () => domains,
      removeDomain: async () => {
        domains = [];
        return { status: "done", value: undefined };
      },
    });
    const remove = await button("Remove domain acme.example");
    remove.focus();
    fireEvent.click(remove);
    click("Remove");
    await screen.findByText("There are no domains yet.");
    assert.ok(document.activeElement === screen.getByRole("heading", { name: "Domains" }));
  });
});

describe("the parts", () => {
  it("profile: renames, and adds and removes a contact", async () => {
    const { named } = mount(<OrganizationProfile />);
    await button("Save");
    type("Name", "Acme Ltd");
    click("Save");
    await said("status", "Saved.");
    assert.deepEqual(named("updateProfile"), [[{ displayName: "Acme Ltd" }]]);
    await waitFor(() => assert.equal(named("getOverview").length, 2));
    type("Kind", "security");
    type("Email address", "soc@acme.example");
    click("Add contact");
    await said("status", "Contact added.");
    assert.deepEqual(named("addContact"), [[{ kind: "security", email: "soc@acme.example", name: "" }]]);
    click("Remove contact it@acme.example");
    click("Remove");
    await said("status", "Contact removed.");
    assert.deepEqual(named("removeContact"), [[OVERVIEW.contacts[0]]]);
  });

  it("member: offers only roles the caller may hand out, and changes roles, status and membership", async () => {
    const onRemoved = vi.fn();
    const { named } = mount(<MemberDetail userId="u1" onRemoved={onRemoved} />);
    await button("Add a role");
    assert.deepEqual(screen.getAllByRole("option").map((node) => node.textContent), ["Viewer"]);
    click("Add a role");
    await said("status", "Role added.");
    assert.deepEqual(named("grantRole"), [["u1", "r2"]]);
    click("Remove role Editor");
    await said("status", "Role removed.");
    click("Deactivate");
    click("Deactivate");
    await said("status", "Member deactivated.");
    assert.deepEqual(named("setMemberStatus"), [["u1", "inactive"]]);
    click("Remove from organization");
    click("Remove from organization");
    await said("status", "Member removed.");
    assert.equal(onRemoved.mock.calls.length, 1);
    await waitFor(() => assert.ok(screen.queryByText("Editor") === null));
  });

  it("member help: shows only what the server offers, and says how far a sign-out went", async () => {
    mount(<MemberSupportMenu userId="u1" />, {
      getMemberSupport: async () => ({
        password_reset: { allowed: false, reason: "support_no_password" },
        end_sessions: { allowed: true, reason: null },
      }),
    });
    await button("Sign out everywhere");
    assert.ok(screen.queryByRole("button", { name: /password|two-step/ }) === null);
    click("Sign out everywhere");
    click("Sign out everywhere");
    await said("status", /^The member's access to this organization was ended/);
  });

  it("member help: the second factor is reset in the portal only", async () => {
    const navigate = vi.fn();
    mount(<MemberSupportMenu userId="u1" />, {}, { navigate });
    fireEvent.click(await button("Reset two-step verification"));
    await waitFor(() => assert.equal(navigate.mock.calls.length, 1));
  });

  it("role: is renamed in its place and created with an identifier", async () => {
    const { named } = mount(<RoleList />);
    fireEvent.click(await button("Rename role Editor"));
    const name = screen.getByRole("textbox", { name: "Rename role Editor" });
    assert.ok(document.activeElement === name);
    type("Rename role Editor", "Author");
    click("Save");
    await said("status", "Role renamed.");
    assert.deepEqual(named("updateRole"), [["r1", { name: "Author" }]]);
    type("Name", "Viewer");
    type("Identifier", "org-viewer");
    click("Create role");
    await said("status", "Role created.");
    assert.deepEqual(named("createRole").map(([input]) => input), [{ name: "Viewer", slug: "org-viewer", description: "" }]);
  });

  it("invitation: sends the chosen roles, and warns when no email went out", async () => {
    const { named } = mount(<InviteMember />, {
      invite: async ({ email }) => ({ status: "done", value: { id: "i2", email, expiresAt: 1_800_000_000, emailSent: false } }),
    });
    await button("Send invitation");
    assert.ok(screen.queryByLabelText("Owner") === null);
    type("Email address", "cy@acme.example");
    fireEvent.click(screen.getByLabelText("Viewer"));
    click("Send invitation");
    await said("alert", /^The invitation for cy@acme\.example was made, but its email could not be sent/);
    assert.deepEqual(named("invite"), [[{ email: "cy@acme.example", roleIds: ["r2"] }]]);
  });

  it("invitation: is revoked after a question", async () => {
    const { named } = mount(<InvitationList />);
    fireEvent.click(await button("Revoke invitation for bo@acme.example"));
    click("Revoke");
    await said("status", "Invitation revoked.");
    assert.deepEqual(named("revokeInvitation"), [["i1"]]);
  });

  it("domain: says what the check found", async () => {
    mount(<DomainList />);
    fireEvent.click(await button("Check acme.example now"));
    await said("alert", /^The TXT record was not found/);
    screen.getByText("sigilen-verify=abc");
  });

  it("single sign-on: is read here and changed in the portal", async () => {
    const navigate = vi.fn();
    const { named } = mount(<SsoStatus />, {}, { navigate });
    await screen.findByText("Last test passed on 14 Nov 2023");
    click("Manage single sign-on");
    await waitFor(() => assert.equal(navigate.mock.calls.length, 1));
    assert.deepEqual(named("createHandoff"), [[{ section: "sso", returnUrl: RETURN_URL }]]);
  });

  it("provisioning: revokes a token, and makes one in the portal only", async () => {
    const { named } = mount(<ProvisioningStatus />, {}, { navigate: vi.fn() });
    fireEvent.click(await button("Revoke token Entra"));
    click("Revoke");
    await said("status", "Token revoked.");
    assert.deepEqual(named("revokeProvisioningToken"), [["dir1", "t1"]]);
    click("Set up and create tokens");
    await waitFor(() => assert.deepEqual(named("createHandoff"), [[{ section: "scim", returnUrl: RETURN_URL }]]));
  });

  it("security: sends only what was changed", async () => {
    const { named } = mount(<SecurityPolicy />);
    await button("Save");
    assert.equal(screen.getByLabelText<HTMLInputElement>("Require a second step").disabled, true);
    fireEvent.click(screen.getByLabelText("Password"));
    fireEvent.click(screen.getByLabelText("Require single sign-on"));
    fireEvent.click(screen.getByLabelText(/^Nobody may/));
    click("Save");
    await said("status", "Sign-in security saved.");
    assert.deepEqual(named("updateSecurityPolicy"), [
      [{ allowedMethods: ["passkey", "sso"], ssoEnforced: true, withoutExclusions: true }],
    ]);
  });

  it("log stream: the secret leaves the page once it was sent, also when it waits for approval", async () => {
    const { named, container } = mount(<LogStreams />, { createLogStream: async () => ({ status: "approval_required", approvalId: "a2" }) });
    await button("Add log stream");
    type("Address", "https://logs.acme.example/new");
    type("Secret or key", "top-secret-value");
    assert.equal(screen.getByLabelText<HTMLInputElement>("Secret or key").type, "password");
    click("Add log stream");
    await said("status", /^Sent for approval/);
    assert.deepEqual(named("createLogStream"), [[{ kind: "webhook", endpoint: "https://logs.acme.example/new", secret: "top-secret-value" }]]);
    assert.equal(screen.getByLabelText<HTMLInputElement>("Secret or key").value, "");
    assert.doesNotMatch(container.innerHTML, /top-secret-value/);
  });

  it("audit: filters by day, and says when the download is cut short", async () => {
    const createObjectURL = vi.fn((_blob: Blob) => "blob:x");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { named } = mount(<AuditLog />, {
      exportAuditEvents: async () => ({ from: "2026-12-01", to: "2026-12-02", events: [], truncated: true }),
    });
    await screen.findByText("organization_updated");
    type("From", "2026-12-01");
    click("Show");
    await waitFor(() => assert.deepEqual(named("listAuditEvents").at(-1), [{ from: "2026-12-01" }]));
    click("Download as JSON");
    await said("alert", /^The download stopped at its limit/);
    assert.deepEqual(named("exportAuditEvents"), [[{ from: "2026-12-01" }]]);
    assert.equal(createObjectURL.mock.calls.length, 1);
    vi.unstubAllGlobals();
  });

  it("approvals: only a person with full access decides", async () => {
    mount(<ApprovalsInbox />, withSections({ members: "manage" }, false));
    await screen.findByText("Claim a domain");
    assert.ok(screen.queryByRole("button") === null);
    cleanup();
    const { named } = mount(<ApprovalsInbox />);
    fireEvent.click(await button("Approve: Claim a domain"));
    click("Approve");
    await said("status", /^Approved\./);
    assert.deepEqual(named("approve"), [["a1"]]);
    click("Reject: Claim a domain");
    await said("status", "Rejected. Nothing was changed.");
    assert.deepEqual(named("reject"), [["a1"]]);
  });

  it("portal button: hidden for a closed section, and tells when the portal cannot be opened", async () => {
    mount(
      <>
        <ManageInPortalButton section="domains">Closed</ManageInPortalButton>
        <ManageInPortalButton />
      </>,
      { ...withSections({ members: "view" }), createHandoff: failsWith("rate_limited", 429) },
    );
    fireEvent.click(await button("Open the admin portal"));
    await said("alert", "This was done often in a short time. Try again later.");
    assert.ok(screen.queryByText("Closed") === null);
  });
});
