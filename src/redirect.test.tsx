import { StrictMode } from "react";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthError, type AuthClient, type LoginResult } from "@sigilen/auth";
import { useAuth } from "./hooks.js";
import { SigilenProvider, type SigilenProviderProps } from "./provider.jsx";
import { useHandleRedirect } from "./use-handle-redirect.js";
import { RequireAuth } from "./require-auth.js";
import { createFakeClient, SERVER_SNAPSHOT } from "./test-utils/fake-client.js";

const ADA = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null } as const;
const ISS = encodeURIComponent("https://acme.sigilen.example");

function setUrl(path: string): string {
  const url = `${location.origin}${path}`;
  window.history.replaceState(null, "", url);
  return url;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

function renderProvider(props: Partial<SigilenProviderProps> & Pick<SigilenProviderProps, "client">, strict = false) {
  const tree = <SigilenProvider {...props} />;
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe("finishing the redirect", () => {
  it("C-02 Strict Mode finishes the redirect once", async () => {
    const url = setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const result: LoginResult = { snapshot: ADA };
    const { client, calls } = createFakeClient({ handleRedirect: () => Promise.resolve(result) });
    const onRedirect = vi.fn();
    renderProvider({ client, onRedirect }, true);
    await waitFor(() => expect(onRedirect).toHaveBeenCalledTimes(1));
    expect(calls.handleRedirect).toEqual([url]);
    expect(onRedirect).toHaveBeenCalledWith(result);
  });

  it("C-07 the default onRedirect only navigates to a same-origin path", async () => {
    for (const appState of ["//evil.example", "https://evil.example", "javascript:alert(1)"]) {
      const { client } = createFakeClient({ handleRedirect: () => Promise.resolve({ snapshot: ADA, appState }) });
      renderProvider({ client });
      await waitFor(() => expect(location.pathname).toBe("/"));
      expect(location.origin).toBe("http://localhost:3000");
      window.history.replaceState(null, "", `/callback?code=c1&state=s1&iss=${ISS}`);
    }
    const { client } = createFakeClient({ handleRedirect: () => Promise.resolve({ snapshot: ADA, appState: "/orders?tab=open#top" }) });
    renderProvider({ client });
    await waitFor(() => expect(location.pathname).toBe("/orders"));
    expect(location.search).toBe("?tab=open");
    expect(location.hash).toBe("#top");
  });

  it("C-05 the default onRedirect leaves no code or state in the address bar", async () => {
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const { client } = createFakeClient({ handleRedirect: () => Promise.resolve({ snapshot: ADA }) });
    renderProvider({ client });
    await waitFor(() => {
      expect(location.search).not.toContain("code=");
      expect(location.search).not.toContain("state=");
      expect(location.search).not.toContain("iss=");
    });
  });

  it("does not call handleRedirect on an ordinary page", async () => {
    setUrl("/orders");
    const { client, calls } = createFakeClient();
    renderProvider({ client }, true);
    await act(async () => {});
    expect(calls.handleRedirect).toEqual([]);
  });

  it("useHandleRedirect finishes the callback once when the provider leaves it to the route", async () => {
    const url = setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const result: LoginResult = { snapshot: ADA };
    const { client, calls } = createFakeClient({ handleRedirect: () => Promise.resolve(result) });
    const wrapper = ({ children }: { readonly children?: React.ReactNode }) => (
      <StrictMode>
        <SigilenProvider client={client} handleRedirect={false}>
          {children}
        </SigilenProvider>
      </StrictMode>
    );
    const { result: state } = renderHook(() => useHandleRedirect(), { wrapper });
    expect(state.current.status).toBe("loading");
    await waitFor(() => expect(state.current.status).toBe("done"));
    expect(calls.handleRedirect).toEqual([url]);
    expect(state.current.result).toBe(result);
    expect(state.current.error).toBe(null);
    expect(location.pathname).toBe("/callback");
  });

  it("exposes a rejection as redirectError on useAuth and does not call onRedirect", async () => {
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const { client } = createFakeClient({ handleRedirect: () => Promise.reject(new AuthError("invalid_state", "replay")) });
    const onRedirect = vi.fn();
    const wrapper = ({ children }: { readonly children?: React.ReactNode }) => (
      <StrictMode>
        <SigilenProvider client={client} onRedirect={onRedirect}>
          {children}
        </SigilenProvider>
      </StrictMode>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.redirectError?.code).toBe("invalid_state"));
    expect(onRedirect).not.toHaveBeenCalled();
  });

  it("useHandleRedirect ends in error on a rejection", async () => {
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const { client } = createFakeClient({ handleRedirect: () => Promise.reject(new AuthError("invalid_state", "replay")) });
    const wrapper = ({ children }: { readonly children?: React.ReactNode }) => (
      <SigilenProvider client={client} handleRedirect={false}>
        {children}
      </SigilenProvider>
    );
    const { result } = renderHook(() => useHandleRedirect(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.code).toBe("invalid_state");
    expect(result.current.result).toBe(null);
  });

  it("maps a non-AuthError rejection to invalid_request", async () => {
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const { client } = createFakeClient({ handleRedirect: () => Promise.reject(new TypeError("network down")) });
    const wrapper = ({ children }: { readonly children?: React.ReactNode }) => (
      <SigilenProvider client={client} handleRedirect={false}>
        {children}
      </SigilenProvider>
    );
    const { result } = renderHook(() => useHandleRedirect(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.code).toBe("invalid_request");
    expect(result.current.error).toBeInstanceOf(AuthError);
  });

  it("useHandleRedirect reports done without a call on an ordinary page", async () => {
    setUrl("/orders");
    const { client, calls } = createFakeClient();
    const wrapper = ({ children }: { readonly children?: React.ReactNode }) => (
      <SigilenProvider client={client} handleRedirect={false}>
        {children}
      </SigilenProvider>
    );
    const { result } = renderHook(() => useHandleRedirect(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("done"));
    expect(calls.handleRedirect).toEqual([]);
    expect(result.current.result).toBe(null);
  });

  it("a custom onRedirect replaces the default and leaves location alone", async () => {
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const result: LoginResult = { snapshot: ADA };
    const { client } = createFakeClient({ handleRedirect: () => Promise.resolve(result) });
    const onRedirect = vi.fn();
    renderProvider({ client, onRedirect });
    await waitFor(() => expect(onRedirect).toHaveBeenCalledWith(result));
    expect(location.pathname).toBe("/callback");
    expect(location.search).toContain("code=c1");
  });
});

describe("a provider remounted mid-redemption", () => {
  function deferred<T>() {
    let resolve: (value: T) => void = () => {};
    let reject: (error: unknown) => void = () => {};
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  function remountTree(client: AuthClient, key: string, onRedirect: () => void, seen: { redirecting: boolean | null; error: string | null }[]) {
    function Probe() {
      const { redirecting, redirectError } = useAuth();
      seen.push({ redirecting, error: redirectError?.code ?? null });
      return null;
    }
    return (
      <SigilenProvider key={key} client={client} onRedirect={onRedirect}>
        <RequireAuth fallback={null}>
          <p>guarded</p>
        </RequireAuth>
        <Probe />
      </SigilenProvider>
    );
  }

  it("C-05 does not start sign-in and calls onRedirect once", async () => {
    const gate = deferred<LoginResult | null>();
    const fake = createFakeClient({
      snapshot: SERVER_SNAPSHOT,
      // Like the core: the query is stripped before the token exchange finishes.
      handleRedirect: () => {
        window.history.replaceState(null, "", "/callback");
        return gate.promise;
      },
    });
    const onRedirect = vi.fn();
    const seen: { redirecting: boolean | null; error: string | null }[] = [];
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const { rerender } = render(remountTree(fake.client, "a", onRedirect, seen));
    await act(async () => {});
    act(() => fake.setSnapshot({ status: "anonymous", user: null, error: null }));
    rerender(remountTree(fake.client, "b", onRedirect, seen));
    await act(async () => {});
    expect(fake.calls.startLogin).toEqual([]);
    expect(seen.at(-1)?.redirecting).toBe(true);
    const result: LoginResult = { snapshot: ADA, appState: "/orders" };
    await act(async () => {
      gate.resolve(result);
      await gate.promise;
    });
    expect(onRedirect).toHaveBeenCalledTimes(1);
    expect(onRedirect).toHaveBeenCalledWith(result);
    expect(seen.at(-1)?.redirecting).toBe(false);
  });

  it("gives the new instance the redirectError on rejection, without onRedirect", async () => {
    const gate = deferred<LoginResult | null>();
    const fake = createFakeClient({
      snapshot: SERVER_SNAPSHOT,
      handleRedirect: () => {
        window.history.replaceState(null, "", "/callback");
        return gate.promise;
      },
    });
    const onRedirect = vi.fn();
    const seen: { redirecting: boolean | null; error: string | null }[] = [];
    setUrl(`/callback?code=c1&state=s1&iss=${ISS}`);
    const { rerender } = render(remountTree(fake.client, "a", onRedirect, seen));
    await act(async () => {});
    act(() => fake.setSnapshot({ status: "anonymous", user: null, error: null }));
    rerender(remountTree(fake.client, "b", onRedirect, seen));
    await act(async () => {});
    expect(seen.at(-1)?.redirecting).toBe(true);
    await act(async () => {
      gate.reject(new AuthError("invalid_state", "replayed"));
      await gate.promise.catch(() => {});
    });
    expect(onRedirect).not.toHaveBeenCalled();
    await waitFor(() => expect(seen.at(-1)?.error).toBe("invalid_state"));
    expect(seen.at(-1)?.redirecting).toBe(false);
  });
});
