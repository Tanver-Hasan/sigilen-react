import { useAdminContext, useOrganizationApi } from "./context.js";
import { ConfirmButton, Gate, ActionButton, MoreButton, readState, Section, useDay, useTranslate, type Inner, type PartProps } from "./parts.js";
import { named } from "./text.js";
import { useChange } from "./use-change.js";
import { usePages } from "./use-load.js";

/** The changes that wait for a second administrator. One who holds the right to approve decides, and never their own. */
export function ApprovalsInbox(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section={null} part={part} name="approvals" title={t("approvals.title")} t={t}>
      {(_manage, { mayDecideApprovals }) => <Approvals part={part} t={t} manage={mayDecideApprovals} />}
    </Gate>
  );
}

function Approvals({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const day = useDay();
  const change = useChange("overview");
  const pages = usePages(
    async (cursor) => {
      const page = await api.listApprovals({ state: "open", ...(cursor !== undefined ? { cursor } : {}) });
      return { items: page.approvals, nextCursor: page.nextCursor };
    },
    [api, revisions.approvals],
  );
  return (
    <Section part={part} name="approvals" title={t("approvals.title")} t={t} change={change} {...readState(pages, pages.items !== null)}>
      {pages.items?.length === 0 ? <p>{t("approvals.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {pages.items?.map((approval) => {
          const action = named(t, "approvals.action.", approval.action);
          return (
            <li key={approval.id}>
              <span>
                <strong>{action}</strong> <span data-status={approval.status}>{named(t, "approvals.status.", approval.status)}</span>
              </span>
              <p>{t("approvals.requested", { person: approval.requestedBy, date: day(approval.requestedAt) })}</p>
              <p>{t("approvals.expires", { date: day(approval.expiresAt) })}</p>
              <dl>
                {Object.entries(approval.summary).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{String(value)}</dd>
                  </div>
                ))}
              </dl>
              {manage && approval.status === "pending" ? (
                <div className="sigilen-org-actions">
                  <ConfirmButton
                    busy={change.busy}
                    label={t("approvals.approveLabel", { action })}
                    question={t("approvals.confirmApprove")}
                    t={t}
                    onConfirm={() => void change.run(() => api.approve(approval.id), { changes: ["approvals"], say: () => t("approvals.approved") })}
                  >
                    {t("approvals.approve")}
                  </ConfirmButton>
                  <ActionButton
                    busy={change.busy}
                    label={t("approvals.rejectLabel", { action })}
                    onClick={() => void change.run(() => api.reject(approval.id), { changes: ["approvals"], say: () => t("approvals.rejected") })}
                  >
                    {t("approvals.reject")}
                  </ActionButton>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <MoreButton pages={pages} t={t} />
    </Section>
  );
}
