import type { OrganizationAgentGrant, OrganizationAuditEvent, OrganizationApi, OrganizationApiClient, OrganizationMember, OrganizationOverview } from "@sigilen/auth";

export const OVERVIEW: OrganizationOverview = {
  id: "org_1",
  name: "acme",
  displayName: "Acme",
  contacts: [{ kind: "technical", email: "it@acme.example", name: "IT" }],
  sections: {
    profile: "manage",
    members: "manage",
    roles: "manage",
    sso: "manage",
    scim: "manage",
    domains: "manage",
    security: "manage",
    audit: "view",
    log_streams: "manage",
    branding: "manage",
    agents: "manage",
  },
  fullAdmin: true,
  mayDecideApprovals: true,
};

export const ADA: OrganizationMember = {
  userId: "u1",
  username: "ada",
  email: "ada@acme.example",
  status: "active",
  source: "manual",
  joinedAt: 1_700_000_000,
  roles: [{ id: "r1", name: "Editor" }],
};

const THEME = {
  primaryColor: "#123456",
  secondaryColor: "#234567",
  backgroundColor: "#ffffff",
  textColor: "#000000",
  logoUrl: null,
  faviconUrl: null,
  fontFamily: "Inter",
  colorScheme: "light",
};

export const AGENT_GRANT: OrganizationAgentGrant = {
  id: "g1",
  agent: { id: "agt_1", purpose: "Travel desk", platform: "custom" },
  member: { userId: "u1", email: "ada@acme.example" },
  scopes: ["orders:read"],
  createdAt: 1_700_000_000,
  expiresAt: null,
  givenForOrganization: true,
};

export const AUDIT_EVENT: OrganizationAuditEvent = {
  id: "e1",
  timestamp: "2026-12-01T10:00:00.000Z",
  type: "organization_updated",
  outcome: "success",
  category: "organization",
  webhookEvent: null,
  actorType: "user",
  actorId: "u1",
  userId: null,
  targetId: null,
  reason: null,
};

const done = { status: "done", value: undefined } as const;

type Calls = { readonly name: keyof OrganizationApi; readonly args: readonly unknown[] }[];

/** An organization with one of everything. `overrides` answers differently; every call is recorded. */
export function createFakeOrganizationApi(overrides: Partial<OrganizationApi> = {}): {
  readonly api: OrganizationApiClient;
  readonly calls: Calls;
  /** The organizations that calls were made for. */
  readonly organizations: string[];
} {
  const calls: Calls = [];
  const domain = {
    id: "d1",
    domain: "acme.example",
    status: "pending",
    txtRecord: { name: "_sigilen.acme.example", value: "sigilen-verify=abc" },
    verifiedAt: null,
  };
  const role = { id: "r1", name: "Editor", slug: "org-editor", description: null, isDefault: false, isAdminRole: false };
  const logStream = {
    id: "s1",
    kind: "webhook",
    endpoint: "https://logs.acme.example/in",
    enabled: true,
    lastStatus: null,
    lastError: null,
    lastAttemptAt: null,
  };
  const base: OrganizationApi = {
    getOverview: async () => OVERVIEW,
    updateProfile: async () => done,
    listMembers: async () => ({ members: [ADA], nextCursor: null, unfinished: false, unread: 0 }),
    getMember: async () => ADA,
    setMemberStatus: async () => done,
    removeMember: async () => done,
    grantRole: async () => done,
    removeRole: async () => done,
    listAssignableRoles: async () => [
      { id: "r1", name: "Editor" },
      { id: "r2", name: "Viewer" },
    ],
    sendPasswordReset: async () => done,
    endSessions: async () => ({ status: "done", value: { scope: "organization_only" } }),
    listInvitations: async () => ({ invitations: [{ id: "i1", email: "bo@acme.example", expiresAt: 1_800_000_000 }], nextCursor: null }),
    invite: async ({ email }) => ({ status: "done", value: { id: "i2", email, expiresAt: 1_800_000_000, emailSent: true } }),
    revokeInvitation: async () => done,
    listRoles: async () => [role],
    createRole: async () => ({ status: "done", value: role }),
    updateRole: async () => done,
    deleteRole: async () => done,
    listDomains: async () => [domain],
    claimDomain: async () => ({ status: "done", value: domain }),
    verifyDomain: async () => ({ status: "done", value: "not_verified" }),
    removeDomain: async () => done,
    listConnections: async () => [{ id: "c1", kind: "oidc", name: "Entra", enabled: true, test: { passed: true, testedAt: 1_700_000_000 } }],
    getConnection: async () => ({
      id: "c1",
      kind: "oidc",
      name: "Entra",
      enabled: true,
      test: null,
      createdAt: 1_700_000_000,
      callbackUrl: "https://acme.sigilen.example/callback",
      clientId: "abc",
      discoveryUrl: null,
      clientSecretExpiresAt: null,
    }),
    getConnectionChange: async () => null,
    getProvisioning: async () => ({
      directories: [
        {
          id: "dir1",
          name: "Entra directory",
          enabled: true,
          baseUrl: "https://acme.sigilen.example/scim/v2/dir1",
          tokens: [{ id: "t1", description: "Entra", status: "active", createdAt: 1_700_000_000, expiresAt: null, lastUsedAt: null }],
          lastActivityAt: null,
        },
      ],
      groupRoles: null,
    }),
    revokeProvisioningToken: async () => done,
    listProvisioningGroups: async () => ({ groups: [], groupCount: 0, nextCursor: null }),
    setGroupRole: async () => ({ status: "done", value: { changed: true } }),
    getBranding: async () => ({ effective: THEME, own: { ...THEME, primaryColor: null } }),
    listAgentGrants: async () => ({ grants: [AGENT_GRANT], nextCursor: null }),
    stopAgentGrant: async () => done,
    getSecurityPolicy: async () => ({
      allowedMethods: null,
      mfaRequired: true,
      ssoEnforced: false,
      excludedUserIds: [],
      exclusionCandidates: [{ userId: "u1", username: "ada", email: null }],
      limits: { allowedMethods: ["password", "passkey", "sso"], mfaRequired: true, mayEnforceSso: true },
    }),
    updateSecurityPolicy: async () => done,
    listLogStreams: async () => [logStream],
    createLogStream: async () => ({ status: "done", value: logStream }),
    deleteLogStream: async () => done,
    listAuditEvents: async () => ({ events: [AUDIT_EVENT], nextCursor: null }),
    exportAuditEvents: async () => ({ from: "2026-12-01", to: "2026-12-02", events: [AUDIT_EVENT], truncated: false }),
    listApprovals: async () => ({
      approvals: [
        {
          id: "a1",
          action: "domains.claim",
          summary: { domain: "acme.example" },
          status: "pending",
          requestedBy: "u2",
          requestedAt: 1_700_000_000,
          expiresAt: 1_800_000_000,
        },
      ],
      nextCursor: null,
    }),
    approve: async () => done,
    reject: async () => done,
    createHandoff: async () => ({ url: "https://acme.sigilen.example/org-portal/go?handoff=orgph_ONE-TIME", expiresIn: 120 }),
    ...overrides,
  };
  const api = new Proxy(base, {
    get(target, name: keyof OrganizationApi) {
      const method: unknown = target[name];
      if (typeof method !== "function") return method;
      return (...args: unknown[]): unknown => {
        calls.push({ name, args });
        return Reflect.apply(method, target, args);
      };
    },
  });
  const organizations: string[] = [];
  const client: OrganizationApiClient = {
    getOverview: () => api.getOverview(),
    forOrganization: (id) => {
      organizations.push(id);
      return api;
    },
  };
  return { api: client, calls, organizations };
}
