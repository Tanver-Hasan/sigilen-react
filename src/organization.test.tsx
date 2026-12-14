import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthError, type AuthClient, type SessionSnapshot, type TokenSet } from "@verifyx/auth";
import { VerifyXProvider } from "./provider.js";
import { useOrganization } from "./use-organization.js";
import { createFakeClient } from "./test-utils/fake-client.js";

const ADA: SessionSnapshot = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null };
const OUT: SessionSnapshot = { status: "anonymous", user: null, error: null };

function tokensWith(organization?: TokenSet["organization"]): Promise<TokenSet> {
  return Promise.resolve({
    accessToken: "AT-MARKER-c60",
    refreshToken: "RT-MARKER-c60",
    idToken: "ID-MARKER-c60",
    accessClaims: {},
    idClaims: {},
    ...(organization !== undefined ? { organization } : {}),
  });
}

function wrapperFor(client: AuthClient) {
  return function Wrapper({ children }: { readonly children?: React.ReactNode }) {
    return <VerifyXProvider client={client} handleRedirect={false}>{children}</VerifyXProvider>;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useOrganization", () => {
  it("C-16 reads the organization from the token claims, never from fetchUser", async () => {
    const { client } = createFakeClient({
      snapshot: ADA,
      getTokens: () => tokensWith({ id: "org_1", name: "acme", roles: ["admin"] }),
    });
    const { result } = renderHook(() => useOrganization(), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.organization).toEqual({ id: "org_1", name: "acme", roles: ["admin"] });
    expect(result.current.error).toBe(null);
  });

  it("C-60 useOrganization exposes no token", async () => {
    const { client } = createFakeClient({
      snapshot: ADA,
      getTokens: () => tokensWith({ id: "org_1", name: "acme", roles: ["admin"] }),
    });
    const seen: unknown[] = [];
    function Probe() {
      const state = useOrganization();
      seen.push(state);
      return <p>{state.organization?.name ?? "none"}</p>;
    }
    const { container } = render(<Probe />, { wrapper: wrapperFor(client) });
    await waitFor(() => expect(container.textContent).toContain("acme"));
    for (const state of seen) {
      const serialized = JSON.stringify(state);
      expect(serialized).not.toContain("AT-MARKER-c60");
      expect(serialized).not.toContain("RT-MARKER-c60");
      expect(serialized).not.toContain("ID-MARKER-c60");
    }
    expect(container.innerHTML).not.toContain("AT-MARKER-c60");
    expect(container.innerHTML).not.toContain("RT-MARKER-c60");
    expect(container.innerHTML).not.toContain("ID-MARKER-c60");
  });

  it("is ready with null when the tokens carry no organization claim", async () => {
    const { client } = createFakeClient({ snapshot: ADA, getTokens: () => tokensWith() });
    const { result } = renderHook(() => useOrganization(), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.organization).toBe(null);
  });

  it("is idle while signed out and never calls getTokens", () => {
    const { client, calls } = createFakeClient({ snapshot: OUT });
    const { result } = renderHook(() => useOrganization(), { wrapper: wrapperFor(client) });
    expect(result.current.status).toBe("idle");
    expect(result.current.organization).toBe(null);
    expect(calls.getTokens).toBe(0);
  });

  it("returns idle on the render after sign-out, with no stale organization", async () => {
    const fake = createFakeClient({ snapshot: ADA, getTokens: () => tokensWith({ id: "org_1", name: "acme", roles: [] }) });
    const { result } = renderHook(() => useOrganization(), { wrapper: wrapperFor(fake.client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => fake.setSnapshot(OUT));
    expect(result.current.status).toBe("idle");
    expect(result.current.organization).toBe(null);
  });

  it("reads the tokens once per signed-in user", async () => {
    const fake = createFakeClient({ snapshot: ADA, getTokens: () => tokensWith({ id: "org_1", name: "acme", roles: [] }) });
    const { result, rerender } = renderHook(() => useOrganization(), { wrapper: wrapperFor(fake.client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender();
    act(() => fake.setSnapshot({ ...ADA }));
    expect(fake.calls.getTokens).toBe(1);
    const bob: SessionSnapshot = { status: "authenticated", user: { sub: "user-2", name: "Bob" }, error: null };
    act(() => fake.setSnapshot(bob));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(fake.calls.getTokens).toBe(2);
  });

  it("C-16 reads the organization for a session without an ID token", async () => {
    const noUser: SessionSnapshot = { status: "authenticated", user: null, error: null };
    const { client, calls } = createFakeClient({
      snapshot: noUser,
      getTokens: () => tokensWith({ id: "org_1", name: "acme", roles: ["member"] }),
    });
    const { result } = renderHook(() => useOrganization(), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.organization).toEqual({ id: "org_1", name: "acme", roles: ["member"] });
    expect(calls.getTokens).toBe(1);
  });

  it("re-reads the tokens once when a user-less session republishes", async () => {
    const noUser: SessionSnapshot = { status: "authenticated", user: null, error: null };
    const fake = createFakeClient({ snapshot: noUser, getTokens: () => tokensWith() });
    const { result, rerender } = renderHook(() => useOrganization(), { wrapper: wrapperFor(fake.client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender();
    expect(fake.calls.getTokens).toBe(1);
    // A publish with a new snapshot object is a new session read.
    act(() => fake.setSnapshot({ ...noUser }));
    await waitFor(() => expect(fake.calls.getTokens).toBe(2));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(JSON.stringify(result.current)).not.toContain("AT-MARKER-c60");
  });

  it("surfaces a rejection as error with its code", async () => {
    const { client } = createFakeClient({
      snapshot: ADA,
      getTokens: () => Promise.reject(new AuthError("invalid_grant", "refresh expired")),
    });
    const { result } = renderHook(() => useOrganization(), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.code).toBe("invalid_grant");
    expect(result.current.organization).toBe(null);
  });
});
