import { act, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthError, type LoginResult, type SessionSnapshot } from "@sigilen/auth";
import { SigilenProvider } from "./provider.js";
import { RequireAuth } from "./require-auth.js";
import { createFakeClient } from "./test-utils/fake-client.js";

const ANON: SessionSnapshot = { status: "anonymous", user: null, error: null };
const ADA: SessionSnapshot = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null };
const LOADING: SessionSnapshot = { status: "loading", user: null, error: null };
const CALLBACK = "/callback?code=c1&state=s1&iss=https://acme.sigilen.example";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

function Guard({ children, ...props }: { readonly children?: ReactNode } & Parameters<typeof RequireAuth>[0]) {
  return <RequireAuth {...props}>{children ?? <p>secret</p>}</RequireAuth>;
}

describe("RequireAuth", () => {
  it("C-07 RequireAuth passes only a same-origin path as appState", async () => {
    const cases: { readonly at: string; readonly returnTo?: string; readonly want: string }[] = [
      { at: "/orders?tab=open#top", want: "/orders?tab=open#top" },
      { at: "/orders", returnTo: "//evil.example", want: "/" },
      { at: "/orders", returnTo: "https://evil.example", want: "/" },
      { at: "/orders", returnTo: "javascript:alert(1)", want: "/" },
      { at: "/orders", returnTo: "/billing", want: "/billing" },
    ];
    for (const c of cases) {
      window.history.replaceState(null, "", c.at);
      const { client, calls } = createFakeClient({ snapshot: ANON });
      const { unmount } = render(
        <SigilenProvider client={client}>
          <Guard returnTo={c.returnTo} />
        </SigilenProvider>,
      );
      await waitFor(() => expect(calls.startLogin.length).toBe(1));
      expect(calls.startLogin[0]?.appState).toBe(c.want);
      unmount();
    }
  });

  it("C-07 sign-in starts exactly once under Strict Mode", async () => {
    const { client, calls } = createFakeClient({ snapshot: ANON });
    const { rerender } = render(
      <StrictMode>
        <SigilenProvider client={client}>
          <Guard />
        </SigilenProvider>
      </StrictMode>,
    );
    await waitFor(() => expect(calls.startLogin.length).toBe(1));
    rerender(
      <StrictMode>
        <SigilenProvider client={client}>
          <Guard />
        </SigilenProvider>
      </StrictMode>,
    );
    await act(async () => {});
    expect(calls.startLogin.length).toBe(1);
  });

  it("passes loginOptions through and the guard's appState wins", async () => {
    window.history.replaceState(null, "", "/orders");
    const { client, calls } = createFakeClient({ snapshot: ANON });
    render(
      <SigilenProvider client={client}>
        <Guard loginOptions={{ organization: "org1", connection: "github", prompt: "consent" }} />
      </SigilenProvider>,
    );
    await waitFor(() => expect(calls.startLogin.length).toBe(1));
    const options = calls.startLogin[0];
    expect(options?.organization).toBe("org1");
    expect(options?.connection).toBe("github");
    expect(options?.prompt).toBe("consent");
    expect(options?.appState).toBe("/orders");
  });

  it("renders the fallback inside role=status while loading and doesn't sign in", () => {
    const { client, calls } = createFakeClient({ snapshot: LOADING });
    render(
      <SigilenProvider client={client}>
        <Guard fallback={<p>one moment</p>} />
      </SigilenProvider>,
    );
    expect(screen.getByRole("status").textContent).toContain("one moment");
    expect(screen.queryByText("secret")).toBe(null);
    expect(calls.startLogin).toEqual([]);
  });

  it("renders the children when authenticated and doesn't sign in", () => {
    const { client, calls } = createFakeClient({ snapshot: ADA });
    render(
      <SigilenProvider client={client}>
        <Guard />
      </SigilenProvider>,
    );
    expect(screen.getByText("secret")).toBeTruthy();
    expect(calls.startLogin).toEqual([]);
  });

  it("shows the redirect error instead of signing in again after a failed callback", async () => {
    window.history.replaceState(null, "", CALLBACK);
    const { client, calls } = createFakeClient({
      snapshot: ANON,
      handleRedirect: () => Promise.reject(new AuthError("invalid_state", "unknown state")),
    });
    render(
      <SigilenProvider client={client}>
        <Guard errorFallback={(error) => <p>sign-in failed: {error.code}</p>} />
      </SigilenProvider>,
    );
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("invalid_state"));
    expect(calls.startLogin).toEqual([]);
  });

  it("doesn't start sign-in while the provider is still finishing a callback", async () => {
    window.history.replaceState(null, "", CALLBACK);
    const gate = new Promise<LoginResult>(() => {});
    const { client, calls } = createFakeClient({ snapshot: ANON, handleRedirect: () => gate });
    render(
      <SigilenProvider client={client}>
        <Guard fallback={<p>signing in</p>} />
      </SigilenProvider>,
    );
    await act(async () => {});
    expect(calls.handleRedirect.length).toBe(1);
    expect(calls.startLogin).toEqual([]);
  });

  it("C-05 does not start sign-in while the provider is redeeming a cleared callback", async () => {
    window.history.replaceState(null, "", CALLBACK);
    let resolveRedemption: (result: LoginResult) => void = () => {};
    const redemption = new Promise<LoginResult>((resolve) => {
      resolveRedemption = resolve;
    });
    const fake = createFakeClient({
      snapshot: LOADING,
      // Like the core: the query is stripped before the token exchange finishes.
      handleRedirect: () => {
        window.history.replaceState(null, "", "/callback");
        return redemption;
      },
    });
    render(
      <SigilenProvider client={fake.client}>
        <Guard />
      </SigilenProvider>,
    );
    await act(async () => {});
    act(() => fake.setSnapshot(ANON));
    await act(async () => {});
    expect(fake.calls.handleRedirect.length).toBe(1);
    expect(fake.calls.startLogin).toEqual([]);
    act(() => {
      fake.setSnapshot(ADA);
      resolveRedemption({ snapshot: ADA });
    });
    await waitFor(() => expect(screen.getByText("secret")).toBeTruthy());
    expect(fake.calls.startLogin).toEqual([]);
  });

  it("renders errorFallback with the code after a login rejection and doesn't retry", async () => {
    const { client, calls } = createFakeClient({
      snapshot: ANON,
      startLogin: () => Promise.reject(new AuthError("invalid_request", "denied")),
    });
    const { rerender } = render(
      <SigilenProvider client={client}>
        <Guard errorFallback={(error) => <p>failed: {error.code}</p>} />
      </SigilenProvider>,
    );
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("invalid_request"));
    rerender(
      <SigilenProvider client={client}>
        <Guard errorFallback={(error) => <p>failed: {error.code}</p>} />
      </SigilenProvider>,
    );
    await act(async () => {});
    expect(calls.startLogin.length).toBe(1);
  });

  it("starts sign-in once when anonymous with a snapshot error", async () => {
    const snapshot: SessionSnapshot = { status: "anonymous", user: null, error: new AuthError("invalid_grant", "refresh expired") };
    const { client, calls } = createFakeClient({ snapshot });
    render(
      <SigilenProvider client={client}>
        <Guard />
      </SigilenProvider>,
    );
    await waitFor(() => expect(calls.startLogin.length).toBe(1));
    await act(async () => {});
    expect(calls.startLogin.length).toBe(1);
  });

  it("C-60 the guard's DOM holds no token string", () => {
    const { client } = createFakeClient({ snapshot: ADA });
    const { container } = render(
      <SigilenProvider client={client}>
        <Guard />
      </SigilenProvider>,
    );
    expect(container.innerHTML).not.toContain("AT-MARKER-c60");
    expect(container.innerHTML).not.toContain("RT-MARKER-c60");
    expect(container.innerHTML).not.toContain("ID-MARKER-c60");
  });
});
