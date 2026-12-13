import { StrictMode } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthError, type AuthClient, type SessionSnapshot } from "@verifyx/auth";
import { useAuth, useAuthClient, useSession } from "./hooks.js";
import { VerifyXProvider } from "./provider.jsx";
import { createFakeClient } from "./test-utils/fake-client.js";

const ADA: SessionSnapshot = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null };

function wrapperFor(client: AuthClient) {
  return function Wrapper({ children }: { readonly children?: React.ReactNode }) {
    return <VerifyXProvider client={client}>{children}</VerifyXProvider>;
  };
}

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void } {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("VerifyXProvider and session hooks", () => {
  it("C-60 no token in hook results, context or DOM", () => {
    const { client, calls } = createFakeClient({ snapshot: ADA });
    const seen: unknown[] = [];
    function Probe() {
      const auth = useAuth();
      const session = useSession();
      seen.push(auth, session);
      return <div>{session.user?.name}</div>;
    }
    const { container } = render(<Probe />, { wrapper: wrapperFor(client) });
    for (const marker of ["AT-MARKER-c60", "RT-MARKER-c60", "ID-MARKER-c60"]) {
      for (const result of seen) {
        expect(JSON.stringify(result)).not.toContain(marker);
      }
      expect(container.innerHTML).not.toContain(marker);
    }
    expect(calls.getTokens).toBe(0);
  });

  it("C-51 unmounting the provider does not destroy an app-owned client and removes its subscription", () => {
    const fake = createFakeClient({ snapshot: ADA });
    const { unmount } = renderHook(() => useSession(), { wrapper: wrapperFor(fake.client) });
    expect(fake.listenerCount()).toBeGreaterThan(0);
    unmount();
    expect(fake.listenerCount()).toBe(0);
    expect(fake.destroyed()).toBe(false);
  });

  it("re-renders when the store snapshot changes", () => {
    const fake = createFakeClient({ snapshot: ADA });
    const { result } = renderHook(() => useSession(), { wrapper: wrapperFor(fake.client) });
    expect(result.current.status).toBe("authenticated");
    act(() => {
      fake.setSnapshot({ status: "anonymous", user: null, error: { code: "invalid_grant" } });
    });
    expect(result.current.status).toBe("anonymous");
    expect(result.current.error?.code).toBe("invalid_grant");
  });

  it("useAuth().login passes options through and pending tracks the call", async () => {
    const gate = deferred<void>();
    const { client, calls } = createFakeClient({ snapshot: ADA, startLogin: () => gate.promise });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapperFor(client) });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.isLoading).toBe(false);
    const options = { organization: "acme", connection: "conn-1", appState: "/orders" };
    let promise: Promise<void> = Promise.resolve();
    act(() => {
      promise = result.current.login(options);
    });
    expect(result.current.pending).toBe("login");
    expect(calls.startLogin).toEqual([options]);
    await act(async () => {
      gate.resolve();
      await promise;
    });
    expect(result.current.pending).toBe(null);
  });

  it("a rejected action reaches the caller with the same AuthError and clears pending", async () => {
    const failure = new AuthError("interaction_required", "no");
    const { client } = createFakeClient({ snapshot: ADA, startLogin: () => Promise.reject(failure) });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapperFor(client) });
    let caught: unknown;
    await act(async () => {
      await result.current.login().then(
        () => {},
        (error: unknown) => {
          caught = error;
        },
      );
    });
    expect(caught).toBe(failure);
    expect(result.current.pending).toBe(null);
  });

  it("loginWithPopup returns the core LoginResult", async () => {
    const loginResult = { snapshot: ADA, appState: "/orders" };
    const { client } = createFakeClient({ snapshot: ADA, startLoginPopup: () => Promise.resolve(loginResult) });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapperFor(client) });
    let returned: unknown;
    await act(async () => {
      returned = await result.current.loginWithPopup();
    });
    expect(returned).toBe(loginResult);
  });

  it("keeps action callback identity across re-renders, including under StrictMode", () => {
    const { client } = createFakeClient({ snapshot: ADA });
    const wrapper = wrapperFor(client);
    for (const strict of [false, true]) {
      const { result, rerender } = renderHook(() => useAuth(), {
        wrapper: strict
          ? ({ children }: { readonly children?: React.ReactNode }) => (
              <StrictMode>
                <VerifyXProvider client={client}>{children}</VerifyXProvider>
              </StrictMode>
            )
          : wrapper,
      });
      const first = { login: result.current.login, loginWithPopup: result.current.loginWithPopup, logout: result.current.logout, stepUp: result.current.stepUp };
      rerender();
      expect(result.current.login).toBe(first.login);
      expect(result.current.loginWithPopup).toBe(first.loginWithPopup);
      expect(result.current.logout).toBe(first.logout);
      expect(result.current.stepUp).toBe(first.stepUp);
    }
  });

  it("useAuthClient returns the provider's client", () => {
    const { client } = createFakeClient({ snapshot: ADA });
    const { result } = renderHook(() => useAuthClient(), { wrapper: wrapperFor(client) });
    expect(result.current).toBe(client);
  });

  it("each hook outside the provider throws the clear error message", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const hooks: [string, () => unknown][] = [
      ["useAuth", useAuth],
      ["useSession", useSession],
      ["useAuthClient", useAuthClient],
    ];
    for (const [name, hook] of hooks) {
      expect(() => renderHook(() => hook())).toThrow(`${name} must be used inside <VerifyXProvider>.`);
    }
  });
});
