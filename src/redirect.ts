import { AuthError, isAuthError, safeReturnTo } from "@verifyx/auth";
import type { AuthClient, LoginResult } from "@verifyx/auth";

const redemptions = new WeakMap<AuthClient, Map<string, Promise<LoginResult | null>>>();

export function finishRedirectOnce(client: AuthClient, url: string): Promise<LoginResult | null> {
  let perClient = redemptions.get(client);
  if (perClient === undefined) {
    perClient = new Map();
    redemptions.set(client, perClient);
  }
  const inflight = perClient.get(url);
  if (inflight !== undefined) return inflight;
  const redemption = client.handleRedirect(url);
  perClient.set(url, redemption);
  return redemption;
}

export function defaultOnRedirect(result: LoginResult): void {
  window.history.replaceState(window.history.state, "", safeReturnTo(result.appState));
}

export function toAuthError(error: unknown): AuthError {
  if (isAuthError(error)) return error;
  return new AuthError("invalid_request", "Sign-in could not be completed.", { cause: error });
}
