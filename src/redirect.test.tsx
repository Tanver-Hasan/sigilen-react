import { StrictMode } from "react";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthError, type LoginResult } from "@verifyx/auth";
import { useAuth } from "./hooks.js";
import { VerifyXProvider, type VerifyXProviderProps } from "./provider.jsx";
import { useHandleRedirect } from "./use-handle-redirect.js";
import { createFakeClient, SERVER_SNAPSHOT } from "./test-utils/fake-client.js";

const ADA = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null } as const;
const ISS = encodeURIComponent("https://acme.verifyx.example");

function setUrl(path: string): string {
  const url = `${location.origin}${path}`;
  window.history.replaceState(null, "", url);
  return url;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

function renderProvider(props: Partial<VerifyXProviderProps> & Pick<VerifyXProviderProps, "client">, strict = false) {
  const tree = <VerifyXProvider {...props} />;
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
        <VerifyXProvider client={client} handleRedirect={false}>
          {children}
        </VerifyXProvider>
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
        <VerifyXProvider client={client} onRedirect={onRedirect}>
          {children}
        </VerifyXProvider>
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
      <VerifyXProvider client={client} handleRedirect={false}>
        {children}
      </VerifyXProvider>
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
      <VerifyXProvider client={client} handleRedirect={false}>
        {children}
      </VerifyXProvider>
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
      <VerifyXProvider client={client} handleRedirect={false}>
        {children}
      </VerifyXProvider>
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
