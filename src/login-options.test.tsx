import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { LoginOptions, LoginResult, StepUpOptions } from "@verifyx/auth";
import { VerifyXProvider } from "./provider.js";
import { useAuth, type UseAuthResult } from "./hooks.js";
import { RequireAuth } from "./require-auth.js";
import { createFakeClient } from "./test-utils/fake-client.js";
import type { AuthClient, SessionSnapshot } from "@verifyx/auth";

const ANON: SessionSnapshot = { status: "anonymous", user: null, error: null };
const ADA: SessionSnapshot = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null };

const EVERY_LOGIN_FIELD: LoginOptions = {
  loginHint: "ada@example.com",
  prompt: "consent",
  maxAge: 300,
  uiLocales: "en fr-CA",
  acrValues: "urn:verifyx:acr:phr",
  appState: "/orders",
  scope: "openid profile orders.read",
  resource: ["https://api.tracker.example", "https://api.billing.example"],
  authorizationDetails: [{ type: "payment_initiation", amount: 42 }],
  responseMode: "query.jwt",
  organization: "org_acme",
  connection: "github",
  database: "default",
  display: "popup",
  idTokenHint: "ID-MARKER-c60",
  claims: JSON.stringify({ id_token: { acr: { values: ["urn:verifyx:acr:phr"] } } }),
};

const EVERY_STEPUP_FIELD: StepUpOptions = {
  scope: "orders.write",
  acrValues: "urn:verifyx:acr:phr",
  maxAge: 60,
  appState: "/billing",
  resource: ["https://api.billing.example"],
  organization: "org_acme",
  connection: "github",
  database: "legacy",
  claims: JSON.stringify({ userinfo: { given_name: { essential: true } } }),
};

function wrapperFor(client: AuthClient) {
  return function Wrapper({ children }: { readonly children?: React.ReactNode }) {
    return <VerifyXProvider client={client} handleRedirect={false}>{children}</VerifyXProvider>;
  };
}

describe("C-09 authorize parameters pass through unchanged", () => {
  it("login passes every typed LoginOptions field through unchanged", async () => {
    const { client, calls } = createFakeClient({ snapshot: ADA });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapperFor(client) });
    await act(async () => {
      await result.current.login(EVERY_LOGIN_FIELD);
    });
    expect(calls.startLogin.length).toBe(1);
    expect(calls.startLogin[0]).toStrictEqual(EVERY_LOGIN_FIELD);
  });

  it("loginWithPopup passes every typed LoginOptions field through unchanged", async () => {
    const { client, calls } = createFakeClient({ snapshot: ADA });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapperFor(client) });
    await act(async () => {
      await result.current.loginWithPopup(EVERY_LOGIN_FIELD);
    });
    expect(calls.startLoginPopup.length).toBe(1);
    expect(calls.startLoginPopup[0]).toStrictEqual(EVERY_LOGIN_FIELD);
  });

  it("stepUp passes every typed StepUpOptions field through unchanged", async () => {
    const { client, calls } = createFakeClient({ snapshot: ADA });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapperFor(client) });
    await act(async () => {
      await result.current.stepUp(EVERY_STEPUP_FIELD);
    });
    expect(calls.stepUp.length).toBe(1);
    expect(calls.stepUp[0]).toStrictEqual(EVERY_STEPUP_FIELD);
  });

  it("RequireAuth passes loginOptions fields through, and its appState wins", async () => {
    window.history.replaceState(null, "", "/orders?tab=open");
    const { client, calls } = createFakeClient({ snapshot: ANON });
    renderHook(
      () => null,
      {
        wrapper: function Outer({ children }: { readonly children?: React.ReactNode }) {
          return (
            <VerifyXProvider client={client} handleRedirect={false}>
              <RequireAuth loginOptions={EVERY_LOGIN_FIELD}>{children}</RequireAuth>
            </VerifyXProvider>
          );
        },
      },
    );
    await waitFor(() => expect(calls.startLogin.length).toBe(1));
    expect(calls.startLogin[0]).toStrictEqual({ ...EVERY_LOGIN_FIELD, appState: "/orders?tab=open" });
  });

  it("the hooks take exactly the core option types", () => {
    expectTypeOf<Parameters<UseAuthResult["login"]>[0]>().toEqualTypeOf<LoginOptions | undefined>();
    expectTypeOf<Parameters<UseAuthResult["stepUp"]>[0]>().toEqualTypeOf<StepUpOptions | undefined>();
    expectTypeOf<Parameters<UseAuthResult["loginWithPopup"]>[0]>().toEqualTypeOf<LoginOptions | undefined>();
    expectTypeOf<ReturnType<UseAuthResult["loginWithPopup"]>>().toEqualTypeOf<Promise<LoginResult>>();
  });
});
