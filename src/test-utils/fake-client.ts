import { AuthError, createAccount } from "@sigilen/auth";
import type { AuthClient, Grant, GrantRequest, LoginOptions, LoginResult, LogoutOptions, SessionSnapshot, StepUpOptions, TokenSet } from "@sigilen/auth";

export const SERVER_SNAPSHOT: SessionSnapshot = Object.freeze({ status: "loading", user: null, error: null });

const notUsed = (): Promise<never> => Promise.reject(new AuthError("invalid_request", "not used in this test"));

export interface FakeCalls {
  readonly startLogin: (LoginOptions | undefined)[];
  readonly startLoginPopup: (LoginOptions | undefined)[];
  readonly logout: (LogoutOptions | undefined)[];
  readonly stepUp: (StepUpOptions | undefined)[];
  readonly handleRedirect: (string | undefined)[];
  readonly getGrant: (GrantRequest | undefined)[];
  readonly hasScope: { scope: string; request: GrantRequest | undefined }[];
  getTokens: number;
}

export interface FakeClientInit {
  readonly snapshot?: SessionSnapshot;
  readonly startLogin?: (options?: LoginOptions) => Promise<void>;
  readonly startLoginPopup?: (options?: LoginOptions) => Promise<LoginResult>;
  readonly logout?: (options?: LogoutOptions) => Promise<void>;
  readonly stepUp?: (options?: StepUpOptions) => Promise<void>;
  readonly handleRedirect?: (callbackUrl?: string) => Promise<LoginResult | null>;
  readonly getGrant?: (request?: GrantRequest) => Promise<Grant>;
  readonly hasScope?: (scope: string, request?: GrantRequest) => boolean;
  readonly getTokens?: () => Promise<TokenSet>;
}

export function createFakeClient(init: FakeClientInit = {}): {
  client: AuthClient;
  setSnapshot(next: SessionSnapshot): void;
  listenerCount(): number;
  calls: FakeCalls;
  destroyed(): boolean;
} {
  let snapshot = init.snapshot ?? { status: "anonymous", user: null, error: null };
  let isDestroyed = false;
  const listeners = new Set<() => void>();
  const calls: FakeCalls = { startLogin: [], startLoginPopup: [], logout: [], stepUp: [], handleRedirect: [], getGrant: [], hasScope: [], getTokens: 0 };

  const client: AuthClient = {
    startLogin(options?: LoginOptions): Promise<void> {
      calls.startLogin.push(options);
      return init.startLogin !== undefined ? init.startLogin(options) : Promise.resolve();
    },
    stepUp(options?: StepUpOptions): Promise<void> {
      calls.stepUp.push(options);
      return init.stepUp !== undefined ? init.stepUp(options) : Promise.resolve();
    },
    checkSession: notUsed,
    startLoginPopup(options?: LoginOptions): Promise<LoginResult> {
      calls.startLoginPopup.push(options);
      return init.startLoginPopup !== undefined ? init.startLoginPopup(options) : Promise.resolve({ snapshot });
    },
    handleRedirect(callbackUrl?: string): Promise<LoginResult | null> {
      calls.handleRedirect.push(callbackUrl);
      return init.handleRedirect !== undefined ? init.handleRedirect(callbackUrl) : Promise.resolve(null);
    },
    finishLogin: notUsed,
    getGrant(request?: GrantRequest): Promise<Grant> {
      calls.getGrant.push(request);
      return init.getGrant !== undefined ? init.getGrant(request) : notUsed();
    },
    getTokens(): Promise<TokenSet> {
      calls.getTokens += 1;
      if (init.getTokens !== undefined) return init.getTokens();
      return Promise.resolve({
        accessToken: "AT-MARKER-c60",
        refreshToken: "RT-MARKER-c60",
        idToken: "ID-MARKER-c60",
        accessClaims: {},
        idClaims: {},
      });
    },
    hasScope(scope: string, request?: GrantRequest): boolean {
      calls.hasScope.push({ scope, request });
      return init.hasScope !== undefined ? init.hasScope(scope, request) : false;
    },
    fetchUser: notUsed,
    fetch: notUsed,
    account: createAccount({
      issuer: "https://acme.sigilen.example",
      clientId: "tracker",
      redirectUri: "https://tracker.example/callback",
      getGrant: notUsed,
      stepUp: notUsed,
      navigate: () => {},
      sessionEnded: () => {},
    }),
    logout(options?: LogoutOptions): Promise<void> {
      calls.logout.push(options);
      return init.logout !== undefined ? init.logout(options) : Promise.resolve();
    },
    destroy(): void {
      isDestroyed = true;
    },
    getSnapshot: () => snapshot,
    getServerSnapshot: () => SERVER_SNAPSHOT,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    whenReady: () => Promise.resolve(),
  };

  return {
    client,
    setSnapshot(next: SessionSnapshot): void {
      snapshot = next;
      listeners.forEach((listener) => listener());
    },
    listenerCount: () => listeners.size,
    calls,
    destroyed: () => isDestroyed,
  };
}
