import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { OrganizationAccess, OrganizationApi, OrganizationOverview, OrganizationSection, StepUpChallenge } from "@sigilen/auth";
import { OrganizationAdminContext, useAdminContext, type OrganizationAdminContextValue, type RevisionKey } from "./context.js";
import { ErrorMessage } from "./parts.js";
import { translator, type OrganizationAdminText } from "./text.js";
import { useLoad } from "./use-load.js";

export interface OrganizationAdminProviderProps {
  /** Create it once, outside React: `createOrganizationApi({ apiBase: "/api/organization" })`. */
  readonly api: OrganizationApi;
  /**
   * Starts a sign-in for the same organization: with the values of `challenge` when a stronger or fresh one is needed,
   * without when the session has ended. Either it leaves the page, or it returns a promise that resolves when the sign-in
   * is done, for example in a window of its own.
   */
  readonly onSignInRequired: (challenge: StepUpChallenge | null) => void | Promise<void>;
  /** The address of this page that the hosted portal comes back to. The organization's policy must name it. */
  readonly returnUrl: string;
  /** Default: `window.location.assign`. */
  readonly navigate?: (url: string) => void;
  readonly text?: OrganizationAdminText;
  /** For dates. Default: the browser's. */
  readonly locale?: string;
  readonly children?: ReactNode;
}

export interface UseOrganizationAdminResult {
  readonly api: OrganizationApi;
  readonly status: "loading" | "ready" | "error";
  readonly organization: OrganizationOverview | null;
  /** What the signed-in person may do in a section; null when it is closed to them. A hint for the page: the server decides. */
  access(section: OrganizationSection): OrganizationAccess | null;
}

/** For parts of your own next to the ones of this package. */
export function useOrganizationAdmin(): UseOrganizationAdminResult {
  const { api, overview, loading } = useAdminContext();
  return {
    api,
    status: overview !== null ? "ready" : loading ? "loading" : "error",
    organization: overview,
    access: (section) => overview?.sections[section] ?? null,
  };
}

function leavePage(url: string): void {
  window.location.assign(url);
}

export function OrganizationAdminProvider({ api, onSignInRequired, returnUrl, navigate = leavePage, text, locale, children }: OrganizationAdminProviderProps) {
  const [revisions, setRevisions] = useState<OrganizationAdminContextValue["revisions"]>({});
  const changed = useCallback((key: RevisionKey) => setRevisions((current) => ({ ...current, [key]: (current[key] ?? 0) + 1 })), []);
  const latest = useRef({ onSignInRequired, navigate });
  latest.current = { onSignInRequired, navigate };

  const { data: overview, loading, error, reload } = useLoad(() => api.getOverview(), [api, revisions.profile]);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const signIn = useCallback(async (challenge: StepUpChallenge | null) => {
    const done = latest.current.onSignInRequired(challenge);
    if (done === undefined) return false;
    await done;
    reloadRef.current();
    return true;
  }, []);
  const go = useCallback((url: string) => latest.current.navigate(url), []);

  const value = useMemo<OrganizationAdminContextValue>(
    () => ({ api, returnUrl, locale, text, overview, loading, revisions, changed, signIn, navigate: go }),
    [api, returnUrl, locale, text, overview, loading, revisions, changed, signIn, go],
  );
  return (
    <OrganizationAdminContext.Provider value={value}>
      {overview === null && error !== null ? <ErrorMessage error={error} t={translator(text)} retry={reload} /> : null}
      {children}
    </OrganizationAdminContext.Provider>
  );
}
