import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAuthClient,
  safeReturnTo,
  type AuthClient,
  type Grant,
  type LoginOptions,
  type LoginResult,
  type LogoutOptions,
  type SessionSnapshot,
  type TokenSet,
} from "@verifyx/auth";
import { VerifyXProvider } from "@verifyx/react";
import { App } from "./App.js";
import { SetupError } from "./setup-error.js";

const ISSUER = "https://acme.verifyx.example";
const API_URL = "https://api.tracker.example/orders";
const RESOURCE = "https://api.tracker.example";
const CALLBACK = "/?code=c&state=s&iss=" + ISSUER;

const ANON: SessionSnapshot = { status: "anonymous", user: null, error: null };
const ADA: SessionSnapshot = {
  status: "authenticated",
  user: { sub: "user-1", name: "Ada", email: "ada@example.com" },
  error: null,
};

interface SampleCalls {
  readonly startLogin: (LoginOptions | undefined)[];
  readonly logout: (LogoutOptions | undefined)[];
  readonly handleRedirect: (string | undefined)[];
}

function createSampleFake(grantFetch: (input: RequestInfo | URL) => Promise<Response>): {
  client: AuthClient;
  calls: SampleCalls;
  publish(snapshot: SessionSnapshot): void;
} {
  let snapshot: SessionSnapshot = ANON;
  const listeners = new Set<() => void>();
  const calls: SampleCalls = { startLogin: [], logout: [], handleRedirect: [] };
  const grant: Grant = {
    audience: RESOURCE,
    scope: "openid profile email",
    expiresAt: 4_000_000_000_000,
    accessToken: () => Promise.resolve("AT-MARKER-c60"),
    fetch: (input: RequestInfo | URL) => grantFetch(input),
  };
  const tokens: TokenSet = {
    accessToken: "AT-MARKER-c60",
    refreshToken: "RT-MARKER-c60",
    idToken: "ID-MARKER-c60",
    accessClaims: {},
    idClaims: {},
    organization: { id: "org_1", name: "acme", roles: ["admin"] },
  };
  // A real client provides members the test doesn't drive; every method the app
  // calls is replaced below. No casts: Object.assign keeps the AuthClient type.
  const base = createAuthClient({
    issuer: ISSUER,
    clientId: "sample",
    redirectUri: "http://localhost:5173/",
    fetch: () => new Promise<Response>(() => {}),
  });
  const client: AuthClient = Object.assign(base, {
    startLogin(options?: LoginOptions): Promise<void> {
      calls.startLogin.push(options);
      return Promise.resolve();
    },
    logout(options?: LogoutOptions): Promise<void> {
      calls.logout.push(options);
      return Promise.resolve();
    },
    handleRedirect(callbackUrl?: string): Promise<LoginResult | null> {
      calls.handleRedirect.push(callbackUrl);
      snapshot = ADA;
      listeners.forEach((listener) => listener());
      return Promise.resolve({ snapshot: ADA, appState: "/profile" });
    },
    getGrant(): Promise<Grant> {
      return Promise.resolve(grant);
    },
    getTokens(): Promise<TokenSet> {
      return Promise.resolve(tokens);
    },
    hasScope(): boolean {
      return true;
    },
    getSnapshot(): SessionSnapshot {
      return snapshot;
    },
    getServerSnapshot(): SessionSnapshot {
      return { status: "loading", user: null, error: null };
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  return {
    client,
    calls,
    publish(next: SessionSnapshot) {
      snapshot = next;
      listeners.forEach((listener) => listener());
    },
  };
}

function TestRoot({ client }: { readonly client: AuthClient }) {
  const navigate = useNavigate();
  return (
    <VerifyXProvider
      client={client}
      onRedirect={(result) => {
        void navigate(safeReturnTo(result.appState, "/"), { replace: true });
      }}
    >
      <App />
    </VerifyXProvider>
  );
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the sample app", () => {
  it("signs in, finishes the callback, calls the API and signs out", async () => {
    vi.stubEnv("VITE_VERIFYX_ISSUER", ISSUER);
    vi.stubEnv("VITE_VERIFYX_CLIENT_ID", "sample");
    vi.stubEnv("VITE_VERIFYX_RESOURCE", RESOURCE);
    vi.stubEnv("VITE_VERIFYX_API_URL", API_URL);
    const grantFetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ orders: 3 }), { status: 200 })));
    const fake = createSampleFake(grantFetch);

    window.history.replaceState(null, "", "/profile");
    const first = render(
      <MemoryRouter initialEntries={["/profile"]}>
        <TestRoot client={fake.client} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(fake.calls.startLogin.length).toBe(1));
    expect(fake.calls.startLogin[0]?.appState).toBe("/profile");
    first.unmount();

    // Back from VerifyX on the callback URL: a fresh mount finishes the redirect.
    window.history.replaceState(null, "", CALLBACK);
    render(
      <MemoryRouter initialEntries={["/"]}>
        <TestRoot client={fake.client} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(fake.calls.handleRedirect.length).toBe(1));
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    expect(screen.getByText("ada@example.com")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("acme", { exact: false })).toBeTruthy());

    const callApi = await screen.findByRole("button", { name: "Call API" });
    await act(async () => {
      callApi.click();
      await Promise.resolve();
    });
    await waitFor(() => expect(grantFetch).toHaveBeenCalledWith(API_URL));
    await waitFor(() => expect(screen.getByText("HTTP 200")).toBeTruthy());

    const signOut = screen.getAllByRole("button", { name: "Sign out" })[0];
    await act(async () => {
      signOut?.click();
      await Promise.resolve();
    });
    expect(fake.calls.logout).toEqual([{ returnTo: "http://localhost:3000/" }]);

    const html = document.body.innerHTML;
    expect(html).not.toContain("AT-MARKER-c60");
    expect(html).not.toContain("RT-MARKER-c60");
    expect(html).not.toContain("ID-MARKER-c60");
  });

  it("renders the setup error when the config is missing", async () => {
    render(<SetupError />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText("VITE_VERIFYX_ISSUER")).toBeTruthy();
    expect(screen.getByText("VITE_VERIFYX_CLIENT_ID")).toBeTruthy();
  });
});
