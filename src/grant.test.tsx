import { act, render, renderHook, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthError, type Grant, type SessionSnapshot } from "@sigilen/auth";
import { SigilenProvider } from "./provider.jsx";
import { useGrant } from "./use-grant.js";
import { useHasScope } from "./use-has-scope.js";
import { createFakeClient } from "./test-utils/fake-client.js";
import type { AuthClient } from "@sigilen/auth";

const ADA: SessionSnapshot = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null };
const OUT: SessionSnapshot = { status: "anonymous", user: null, error: null };
const API = "https://api.tracker.example";

function makeGrant(scope = "orders.read"): Grant {
  return {
    audience: API,
    scope,
    expiresAt: 1_700_000_600_000,
    accessToken: vi.fn(() => Promise.resolve("AT-MARKER-c60")),
    fetch: vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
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

function wrapperFor(client: AuthClient) {
  return function Wrapper({ children }: { readonly children?: React.ReactNode }) {
    return <SigilenProvider client={client} handleRedirect={false}>{children}</SigilenProvider>;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useGrant", () => {
  it("C-40 useGrant passes the request through and returns the core grant", async () => {
    const grant = makeGrant();
    const { client, calls } = createFakeClient({ snapshot: ADA, getGrant: () => Promise.resolve(grant) });
    const request = { resource: API, scope: "orders.read", allowedOrigins: ["https://shop.example"] };
    const { result } = renderHook(() => useGrant(request), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(calls.getGrant).toEqual([request]);
    expect(result.current.grant).toBe(grant);
    expect(result.current.error).toBe(null);
  });

  it("C-60 useGrant results contain no token string", async () => {
    const grant = makeGrant();
    const { client } = createFakeClient({ snapshot: ADA, getGrant: () => Promise.resolve(grant) });
    const seen: unknown[] = [];
    function Probe() {
      const state = useGrant({ resource: API });
      seen.push(state);
      return <div>{state.status}</div>;
    }
    const { container } = render(<Probe />, { wrapper: wrapperFor(client) });
    await waitFor(() => expect(container.textContent).toBe("ready"));
    for (const result of seen) {
      expect(JSON.stringify(result)).not.toContain("AT-MARKER-c60");
      expect(JSON.stringify(result)).not.toContain("RT-MARKER-c60");
      expect(JSON.stringify(result)).not.toContain("ID-MARKER-c60");
    }
    expect(container.innerHTML).not.toContain("AT-MARKER-c60");
    expect(grant.accessToken).not.toHaveBeenCalled();
  });

  it("stays idle while signed out and starts after sign-in", async () => {
    const fake = createFakeClient({ snapshot: OUT, getGrant: () => Promise.resolve(makeGrant()) });
    const { result } = renderHook(() => useGrant({ resource: API }), { wrapper: wrapperFor(fake.client) });
    expect(result.current.status).toBe("idle");
    expect(result.current.grant).toBe(null);
    expect(fake.calls.getGrant).toEqual([]);
    act(() => fake.setSnapshot(ADA));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(fake.calls.getGrant.length).toBe(1);
  });

  it("resets to idle with no stale grant on the render after sign-out", async () => {
    const fake = createFakeClient({ snapshot: ADA, getGrant: () => Promise.resolve(makeGrant()) });
    const { result } = renderHook(() => useGrant({ resource: API }), { wrapper: wrapperFor(fake.client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => fake.setSnapshot(OUT));
    expect(result.current.status).toBe("idle");
    expect(result.current.grant).toBe(null);
    expect(result.current.error).toBe(null);
  });

  it("re-requests on a user switch and drops the old user's late result", async () => {
    const gates: ReturnType<typeof deferred<Grant>>[] = [];
    const fake = createFakeClient({
      snapshot: ADA,
      getGrant: () => {
        const gate = deferred<Grant>();
        gates.push(gate);
        return gate.promise;
      },
    });
    const { result } = renderHook(() => useGrant({ resource: API }), { wrapper: wrapperFor(fake.client) });
    await waitFor(() => expect(gates.length).toBe(1));
    act(() => fake.setSnapshot({ status: "authenticated", user: { sub: "user-2", name: "Bob" }, error: null }));
    expect(result.current.status).toBe("loading");
    expect(result.current.grant).toBe(null);
    await waitFor(() => expect(gates.length).toBe(2));
    const grantBob = makeGrant();
    await act(async () => {
      gates[1]?.resolve(grantBob);
      await gates[1]?.promise;
    });
    expect(result.current.status).toBe("ready");
    expect(result.current.grant).toBe(grantBob);
    // The first user's late result is dropped, not shown.
    const grantAda = makeGrant();
    await act(async () => {
      gates[0]?.resolve(grantAda);
      await gates[0]?.promise;
    });
    expect(result.current.grant).toBe(grantBob);
  });

  it("keeps the newest result when responses arrive out of order", async () => {
    const gates: ReturnType<typeof deferred<Grant>>[] = [];
    const fake = createFakeClient({
      snapshot: ADA,
      getGrant: () => {
        const gate = deferred<Grant>();
        gates.push(gate);
        return gate.promise;
      },
    });
    let scope = "orders.read";
    const { result, rerender } = renderHook(() => useGrant({ resource: API, scope }), { wrapper: wrapperFor(fake.client) });
    await waitFor(() => expect(gates.length).toBe(1));
    scope = "orders.write";
    rerender();
    await waitFor(() => expect(gates.length).toBe(2));
    const second = makeGrant("orders.write");
    await act(async () => {
      gates[1]?.resolve(second);
      await gates[1]?.promise;
    });
    const first = makeGrant("orders.read");
    await act(async () => {
      gates[0]?.resolve(first);
      await gates[0]?.promise;
    });
    expect(result.current.status).toBe("ready");
    expect(result.current.grant).toBe(second);
  });

  it("drops a result that arrives after unmount, without a React warning", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const gate = deferred<Grant>();
    const { client } = createFakeClient({ snapshot: ADA, getGrant: () => gate.promise });
    const { unmount } = renderHook(() => useGrant({ resource: API }), { wrapper: wrapperFor(client) });
    await act(async () => {});
    unmount();
    await act(async () => {
      gate.resolve(makeGrant());
      await gate.promise;
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("calls getGrant once for an inline request object across re-renders", async () => {
    const { client, calls } = createFakeClient({ snapshot: ADA, getGrant: () => Promise.resolve(makeGrant()) });
    const { result, rerender } = renderHook(() => useGrant({ resource: API, scope: "orders.read" }), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender();
    rerender();
    expect(calls.getGrant.length).toBe(1);
  });

  it("reports a rejection as error and retries", async () => {
    let attempt = 0;
    const grant = makeGrant();
    const { client } = createFakeClient({
      snapshot: ADA,
      getGrant: () => {
        attempt += 1;
        return attempt === 1 ? Promise.reject(new AuthError("invalid_grant", "expired")) : Promise.resolve(grant);
      },
    });
    const { result } = renderHook(() => useGrant({ resource: API }), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.code).toBe("invalid_grant");
    expect(result.current.grant).toBe(null);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.grant).toBe(grant);
    expect(attempt).toBe(2);
  });
});

describe("useHasScope", () => {
  it("C-43 useHasScope is false when expired or missing and does not fetch", async () => {
    const grant = makeGrant();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { client, calls } = createFakeClient({
      snapshot: ADA,
      getGrant: () => Promise.resolve(grant),
      hasScope: () => false,
    });
    const { result } = renderHook(() => useHasScope("admin"), { wrapper: wrapperFor(client) });
    expect(result.current).toBe(false);
    expect(calls.getGrant).toEqual([]);
    expect(grant.fetch).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("re-evaluates on a store change and passes the resource through", async () => {
    let allowed = false;
    const fake = createFakeClient({
      snapshot: ADA,
      hasScope: (scope, request) => {
        if (request?.resource === API && scope === "orders.write") return allowed;
        return false;
      },
    });
    const { result } = renderHook(() => useHasScope("orders.write", { resource: API }), { wrapper: wrapperFor(fake.client) });
    expect(result.current).toBe(false);
    allowed = true;
    act(() => fake.setSnapshot({ ...ADA }));
    expect(result.current).toBe(true);
    expect(fake.calls.hasScope).toContainEqual({ scope: "orders.write", request: { resource: API } });
  });

  it("C-71 useHasScope matches the server render during hydration", async () => {
    const { client } = createFakeClient({ snapshot: ADA, hasScope: () => true });
    function Scope() {
      return <p>{String(useHasScope("orders.read"))}</p>;
    }
    const element = (
      <SigilenProvider client={client}>
        <Scope />
      </SigilenProvider>
    );
    const html = renderToString(element);
    expect(html).toContain("false");

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const recoverable: unknown[] = [];
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(container, element, {
        onRecoverableError: (error: unknown) => {
          recoverable.push(error);
        },
      });
    });
    expect(recoverable).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.textContent).toContain("true");
  });
});
