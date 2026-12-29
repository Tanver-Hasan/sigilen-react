import { createContext, useContext } from "react";
import type { OrganizationApi, OrganizationOverview, OrganizationSection, StepUpChallenge } from "@sigilen/auth";
import type { OrganizationAdminText } from "./text.js";

export interface OrganizationAdminContextValue {
  /** The calls for the organization of `overview`. Null as long as nobody knows which one it is. */
  readonly api: OrganizationApi | null;
  readonly returnUrl: string;
  readonly locale: string | undefined;
  readonly text: OrganizationAdminText | undefined;
  readonly overview: OrganizationOverview | null;
  readonly loading: boolean;
  /** Grows with every change to a section, so that every part that shows it reads it again. */
  readonly revisions: Readonly<Partial<Record<RevisionKey, number>>>;
  changed(key: RevisionKey): void;
  /** Reads the overview again. When the person is signed in to another organization by now, every part starts again. */
  reload(): void;
  /** Resolves with false when the page is being left for the sign-in. */
  signIn(challenge: StepUpChallenge | null): Promise<boolean>;
  navigate(url: string): void;
}

export type RevisionKey = OrganizationSection | "approvals";

export const OrganizationAdminContext = createContext<OrganizationAdminContextValue | null>(null);

export function useAdminContext(): OrganizationAdminContextValue {
  const value = useContext(OrganizationAdminContext);
  if (value === null) throw new Error("Organization administration parts must be used inside <OrganizationAdminProvider>.");
  return value;
}

/** For what is behind a gate: a part is shown only when the organization is known. */
export function useOrganizationApi(): OrganizationApi {
  const { api } = useAdminContext();
  if (api === null) throw new Error("The organization is not known yet.");
  return api;
}
