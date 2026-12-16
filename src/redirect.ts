import { AuthError, isAuthError, safeReturnTo } from "@sigilen/auth";
import type { AuthClient, LoginResult } from "@sigilen/auth";

const redemptions = new WeakMap<AuthClient, Map<string, Promise<LoginResult | null>>>();
const unsettled = new WeakMap<AuthClient, Promise<LoginResult | null>>();
const handled = new WeakSet<Promise<LoginResult | null>>();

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
  unsettled.set(client, redemption);
  const clear = () => {
    if (unsettled.get(client) === redemption) unsettled.delete(client);
  };
  redemption.then(clear, clear);
  return redemption;
}

export function pendingRedemption(client: AuthClient): Promise<LoginResult | null> | undefined {
  return unsettled.get(client);
}

export function claimRedemption(redemption: Promise<LoginResult | null>): boolean {
  if (handled.has(redemption)) return false;
  handled.add(redemption);
  return true;
}

export function defaultOnRedirect(result: LoginResult): void {
  window.history.replaceState(window.history.state, "", safeReturnTo(result.appState));
}

export function toAuthError(error: unknown): AuthError {
  if (isAuthError(error)) return error;
  return new AuthError("invalid_request", "Sign-in could not be completed.", { cause: error });
}
