import { isAuthError, OrganizationApiError, type OrganizationPortalSection, type StepUpChallenge } from "@sigilen/auth";
import { isTextKey, type Translate } from "./text.js";

/** What became of the last thing the person did. */
export type Outcome =
  | { readonly kind: "done"; readonly text: string }
  | { readonly kind: "warning"; readonly text: string }
  | { readonly kind: "approval" }
  /** `challenge`: the sign-in the server asks for. Null when the session has ended. */
  | { readonly kind: "signIn"; readonly challenge: StepUpChallenge | null }
  | { readonly kind: "repeat" }
  | { readonly kind: "handoff"; readonly section: OrganizationPortalSection }
  /** Nobody answered, or not in a way that can be read: the change may have been made. */
  | { readonly kind: "unknown"; readonly error: unknown }
  /** The session is for another organization than the one on screen. */
  | { readonly kind: "organizationChanged" }
  | { readonly kind: "error"; readonly error: unknown };

const SESSION_ENDED: ReadonlySet<string> = new Set([
  "login_required",
  "interaction_required",
  "invalid_token",
  "invalid_grant",
  "invalid_client",
  "unauthorized_client",
]);

/** `section`: where the hosted portal opens when the server does not name one. */
export function outcomeOf(error: unknown, section: OrganizationPortalSection): Outcome {
  if (error instanceof OrganizationApiError && error.challenge !== undefined) return { kind: "signIn", challenge: error.challenge };
  if (error instanceof OrganizationApiError && error.code === "hosted_handoff_required") {
    return { kind: "handoff", section: error.handoffSection ?? section };
  }
  if (isAuthError(error) && error.code === "organization_changed") return { kind: "organizationChanged" };
  if (isAuthError(error) && SESSION_ENDED.has(error.code)) return { kind: "signIn", challenge: null };
  return { kind: "error", error };
}

/** For a change: an error that does not say that nothing was done is no refusal. */
export function changeOutcomeOf(error: unknown, section: OrganizationPortalSection): Outcome {
  const unread = !(error instanceof OrganizationApiError) && isAuthError(error) && error.code === "invalid_request";
  return isAuthError(error) && (error.code === "network_error" || unread) ? { kind: "unknown", error } : outcomeOf(error, section);
}

/** Only sentences of this package or the application's. What the server wrote is for logs. */
export function errorText(error: unknown, t: Translate): string {
  if (!isAuthError(error)) return t("error.unknown");
  const reason = error instanceof OrganizationApiError ? error.reason : undefined;
  const key = [reason, error.code].map((code) => `error.${code}`).find(isTextKey) ?? "error.unknown";
  const requestId = error instanceof OrganizationApiError ? error.requestId : undefined;
  return `${t(key)}${requestId !== undefined ? ` ${t("reference", { id: requestId })}` : ""}`;
}
