import type { ReactNode } from "react";
import type { OrganizationPortalSection } from "@sigilen/auth";
import { useAdminContext } from "./context.js";
import { HandoffButton, useTranslate } from "./parts.js";
import type { OrganizationAdminText } from "./text.js";

export interface ManageInPortalButtonProps {
  /** Where the portal opens. Default: its overview. */
  readonly section?: OrganizationPortalSection;
  readonly text?: OrganizationAdminText;
  /** Default: "Open the admin portal". */
  readonly children?: ReactNode;
}

/** Goes on in the hosted portal, which comes back to the provider's `returnUrl`. Absent for a section that is closed. */
export function ManageInPortalButton({ section = "overview", text, children }: ManageInPortalButtonProps) {
  const { overview } = useAdminContext();
  const t = useTranslate(text);
  if (overview === null || (section !== "overview" && overview.sections[section] === undefined)) return null;
  return <HandoffButton section={section} label={children ?? t("handoffAction")} t={t} />;
}
