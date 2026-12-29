import { createContext, useContext } from "react";
import type { OrganizationApi, OrganizationOverview, OrganizationSection, StepUpChallenge } from "@sigilen/auth";
import type { OrganizationAdminText } from "./text.js";

export interface OrganizationAdminContextValue {
  readonly api: OrganizationApi;
  readonly returnUrl: string;
  readonly locale: string | undefined;
  readonly text: OrganizationAdminText | undefined;
  readonly overview: OrganizationOverview | null;
  readonly loading: boolean;
  /** Grows with every change to a section, so that every part that shows it reads it again. */
  readonly revisions: Readonly<Partial<Record<RevisionKey, number>>>;
  changed(key: RevisionKey): void;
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
