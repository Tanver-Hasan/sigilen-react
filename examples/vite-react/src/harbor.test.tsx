import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  type StepUpOptions,
  type TokenSet,
} from "@verifyx/auth";
import { VerifyXProvider } from "@verifyx/react";
import { App } from "./App.js";
import { SetupError } from "./setup-error.js";

const ISSUER = "https://acme.verifyx.example";
const RESOURCE = "https://api.harbor-bank.example";

const ANON: SessionSnapshot = { status: "anonymous", user: null, error: null };
const ADA: SessionSnapshot = {
  status: "authenticated",
  user: { sub: "user-1", name: "Ada Lovelace", email: "ada@example.com" },
  error: null,
};

const ACCOUNTS = {
  accounts: [
    { id: "a-check", type: "checking", name: "Everyday Checking", mask: "4321", currency: "USD", balanceCents: 412_094, availableCents: 412_094 },
    { id: "a-save", type: "savings", name: "Harbor Savings", mask: "8765", currency: "USD", balanceCents: 1_280_450, availableCents: 1_280_450 },
  ],
};

const TRANSACTIONS = {
  transactions: [
    { id: "t-1", accountId: "a-check", postedAt: "2026-01-02T10:00:00Z", description: "Payroll — Harbor Bank", category: "income", amountCents: 320_000, balanceAfterCents: 412_094 },
    { id: "t-2", accountId: "a-check", postedAt: "2026-01-03T11:00:00Z", description: "Blue Bottle Coffee", category: "dining", amountCents: -860, balanceAfterCents: 92_094 },
    { id: "t-3", accountId: "a-check", postedAt: "2026-01-04T12:00:00Z", description: "Metro transit", category: "transport", amountCents: -275, balanceAfterCents: 91_819 },
  ],
  nextCursor: null,
};

const PAYEES = {
  payees: [
    { id: "p-1", name: "City Power & Light", bank: "First National", mask: "9911" },
    { id: "p-2", name: "North Water", bank: "First National", mask: "2204" },
  ],
};

const ME = { sub: "user-1", scope: ["accounts:read", "transfers:write"], acr: "urn:verifyx:aal:2", authTime: 1_770_000_000, bound: true };

const TRANSFER = {
  transfer: {
    id: "tr-1",
    status: "completed",
    fromAccountId: "a-check",
    to: { type: "payee", payeeId: "p-1" },
    amountCents: 5000,
    memo: "electric bill",
    createdAt: "2026-01-05T09:00:00Z",
  },
};

interface BankFake {
  readonly fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  readonly transferCalls: RequestInit[];
  failNextTransfer(): void;
}

function createBankFake(): BankFake {
  const transferCalls: RequestInit[] = [];
  let failTransfer = false;
  return {
    transferCalls,
    failNextTransfer() {
      failTransfer = true;
    },
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
        Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } }));
      if (url.pathname === "/v1/me") return json(ME);
      if (url.pathname === "/v1/accounts") return json(ACCOUNTS);
      if (url.pathname === "/v1/payees") return json(PAYEES);
      if (url.pathname === "/v1/transfers" && init?.method === "POST") {
        transferCalls.push(init);
        if (failTransfer) {
          failTransfer = false;
          return Promise.resolve(
            new Response(JSON.stringify({ error: "insufficient_user_authentication" }), {
              status: 401,
              headers: {
                "content-type": "application/json",
                "www-authenticate": 'DPoP error="insufficient_user_authentication", acr_values="urn:verifyx:aal:2", max_age=300',
              },
            }),
          );
        }
        return json(TRANSFER, 201);
      }
      const txMatch = /^\/v1\/accounts\/([^/]+)\/transactions$/.exec(url.pathname);
      if (txMatch !== null) return json(TRANSACTIONS);
      return Promise.resolve(new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } }));
    },
  };
}

interface SampleCalls {
  readonly startLogin: (LoginOptions | undefined)[];
  readonly logout: (LogoutOptions | undefined)[];
  readonly stepUp: (StepUpOptions | undefined)[];
}

function createSampleFake(bank: BankFake, hasScopeImpl: (scope: string) => boolean = () => true) {
  let snapshot: SessionSnapshot = ANON;
  const listeners = new Set<() => void>();
  const calls: SampleCalls = { startLogin: [], logout: [], stepUp: [] };
  const grant: Grant = {
    audience: RESOURCE,
    scope: "openid profile email offline_access accounts:read transfers:write",
    expiresAt: 4_000_000_000_000,
    accessToken: () => Promise.resolve("AT-MARKER-c60"),
    fetch: (input: RequestInfo | URL, init?: RequestInit) => bank.fetch(input, init),
  };
  const tokens: TokenSet = {
    accessToken: "AT-MARKER-c60",
    refreshToken: "RT-MARKER-c60",
    idToken: "ID-MARKER-c60",
    accessClaims: {},
    idClaims: {},
    organization: { id: "org_1", name: "Harbor Credit Union", roles: ["member"] },
  };
  // A real client provides members the test doesn't drive; every method the app
  // calls is replaced below. No casts: Object.assign keeps the AuthClient type.
  const base = createAuthClient({
    issuer: ISSUER,
    clientId: "harbor",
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
    stepUp(options?: StepUpOptions): Promise<void> {
      calls.stepUp.push(options);
      return Promise.resolve();
    },
    handleRedirect(): Promise<LoginResult | null> {
      snapshot = ADA;
      listeners.forEach((listener) => listener());
      return Promise.resolve({ snapshot: ADA, appState: "/app" });
    },
    getGrant(): Promise<Grant> {
      return Promise.resolve(grant);
    },
    getTokens(): Promise<TokenSet> {
      return Promise.resolve(tokens);
    },
    hasScope(scope: string): boolean {
      return hasScopeImpl(scope);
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

function renderAt(client: AuthClient, path: string) {
  window.history.replaceState(null, "", path);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TestRoot client={client} />
    </MemoryRouter>,
  );
}

function stubEnv() {
  vi.stubEnv("VITE_VERIFYX_ISSUER", ISSUER);
  vi.stubEnv("VITE_VERIFYX_CLIENT_ID", "harbor");
}

function authenticated(): SessionSnapshot {
  return ADA;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Harbor Bank", () => {
  it("starts sign-in once for anonymous /app with appState /app", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank);
    renderAt(fake.client, "/app");
    await waitFor(() => expect(fake.calls.startLogin.length).toBe(1));
    expect(fake.calls.startLogin[0]?.appState).toBe("/app");
    await waitFor(() => {
      const startLogin = fake.calls.startLogin;
      expect(startLogin.length).toBe(1);
    });
  });

  it("shows the overview total and accounts in USD", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank);
    fake.publish(authenticated());
    renderAt(fake.client, "/app");
    await waitFor(() => expect(screen.getByText(/16,925\.44/)).toBeTruthy());
    expect(screen.getByText(/Everyday Checking/)).toBeTruthy();
    expect(screen.getByText(/Harbor Savings/)).toBeTruthy();
    const html = document.body.innerHTML;
    expect(html).not.toContain("AT-MARKER-c60");
    expect(html).not.toContain("RT-MARKER-c60");
    expect(html).not.toContain("ID-MARKER-c60");
  });

  it("shows transactions on the account page and search filters them", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank);
    fake.publish(authenticated());
    renderAt(fake.client, "/app/accounts/a-check");
    await waitFor(() => expect(screen.getByText("Payroll — Harbor Bank")).toBeTruthy());
    expect(screen.getByText("Metro transit")).toBeTruthy();
    const search = screen.getByRole("searchbox", { name: /search/i });
    fireEvent.change(search, { target: { value: "coffee" } });
    await waitFor(() => expect(screen.getByText("Blue Bottle Coffee")).toBeTruthy());
    expect(screen.queryByText("Metro transit")).toBeNull();
  });

  it("runs the transfer step-up challenge, resumes the draft and completes", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank);
    fake.publish(authenticated());
    renderAt(fake.client, "/app/transfer");

    const from = await screen.findByLabelText(/^from/i);
    const to = await screen.findByLabelText(/^to/i);
    fireEvent.change(from, { target: { value: "a-check" } });
    fireEvent.change(to, { target: { value: "payee:p-1" } });
    fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: "50.00" } });
    fireEvent.change(screen.getByLabelText(/memo/i), { target: { value: "electric bill" } });
    await act(async () => {
      screen.getByRole("button", { name: /review/i }).click();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByText(/review your transfer/i)).toBeTruthy());
    bank.failNextTransfer();
    await act(async () => {
      screen.getByRole("button", { name: /send/i }).click();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByText(/confirm it.?s you/i)).toBeTruthy());
    await act(async () => {
      screen.getByRole("button", { name: /verify/i }).click();
      await Promise.resolve();
    });
    expect(fake.calls.stepUp.length).toBe(1);
    expect(fake.calls.stepUp[0]?.acrValues).toBe("urn:verifyx:aal:2");
    expect(fake.calls.stepUp[0]?.maxAge).toBe(300);
    expect(fake.calls.stepUp[0]?.appState).toBe("/app/transfer?resume=1");
    expect(window.sessionStorage.getItem("harbor:transfer-draft")).not.toBeNull();

    // Back from VerifyX: the draft restores review and completes.
    window.sessionStorage.setItem(
      "harbor:transfer-draft",
      JSON.stringify({ fromAccountId: "a-check", to: { type: "payee", payeeId: "p-1" }, amountCents: 5000, memo: "electric bill", idempotencyKey: "idem-1" }),
    );
    renderAt(fake.client, "/app/transfer?resume=1");
    await waitFor(() => expect(screen.getByText(/review your transfer/i)).toBeTruthy());
    await act(async () => {
      screen.getByRole("button", { name: /send/i }).click();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText(/transfer sent/i)).toBeTruthy());
    expect(window.sessionStorage.getItem("harbor:transfer-draft")).toBeNull();
    const html = document.body.innerHTML;
    expect(html).not.toContain("AT-MARKER-c60");
  });

  it("shows the step-up panel before posting when the scope is missing", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank, (scope) => scope !== "transfers:write");
    fake.publish(authenticated());
    renderAt(fake.client, "/app/transfer");
    await waitFor(() => expect(screen.getByText(/confirm it.?s you/i)).toBeTruthy());
    expect(bank.transferCalls.length).toBe(0);
  });

  it("keys the scope-missing panel off a configured orders:write transfer scope", async () => {
    stubEnv();
    vi.stubEnv("VITE_BANK_TRANSFER_SCOPE", "orders:write");
    const bank = createBankFake();
    const fake = createSampleFake(bank, (scope) => scope !== "orders:write");
    fake.publish(authenticated());
    renderAt(fake.client, "/app/transfer");
    await waitFor(() => expect(screen.getByText(/confirm it.?s you/i)).toBeTruthy());
    expect(bank.transferCalls.length).toBe(0);
  });

  it("shows the assurance level and hosted account links on the security page", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank);
    fake.publish(authenticated());
    renderAt(fake.client, "/app/security");
    await waitFor(() => expect(screen.getByText("Multi-factor (AAL2)")).toBeTruthy());
    const security = screen.getByRole("link", { name: /security settings/i });
    expect(security.getAttribute("href")).toContain(ISSUER);
    expect(security.getAttribute("href")).toContain("/account/security");
    const passkey = screen.getByRole("link", { name: /passkey/i });
    expect(passkey.getAttribute("href")).toContain(ISSUER);
    const html = document.body.innerHTML;
    expect(html).not.toContain("AT-MARKER-c60");
  });

  it("signs out with the app origin as returnTo", async () => {
    stubEnv();
    const bank = createBankFake();
    const fake = createSampleFake(bank);
    fake.publish(authenticated());
    renderAt(fake.client, "/app");
    const menu = await screen.findByRole("button", { name: /ada lovelace/i });
    await act(async () => {
      menu.click();
      await Promise.resolve();
    });
    const signOut = screen.getByRole("button", { name: /sign out/i });
    await act(async () => {
      signOut.click();
      await Promise.resolve();
    });
    expect(fake.calls.logout).toEqual([{ returnTo: "http://localhost:3000/" }]);
  });

  it("renders the setup error when the config is missing", async () => {
    vi.stubEnv("VITE_VERIFYX_ISSUER", "");
    vi.stubEnv("VITE_VERIFYX_CLIENT_ID", "");
    render(<SetupError />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText("VITE_VERIFYX_ISSUER")).toBeTruthy();
    expect(screen.getByText("VITE_VERIFYX_CLIENT_ID")).toBeTruthy();
  });
});
