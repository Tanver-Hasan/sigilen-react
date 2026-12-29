import { useState } from "react";
import type { OrganizationAuditExport, OrganizationAuditFilter } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ActionButton, Form, Gate, Input, MoreButton, readState, Section, useTranslate, When, type Inner, type PartProps } from "./parts.js";
import { useChange } from "./use-change.js";
import { usePages } from "./use-load.js";

/** What happened in the organization, newest first, and a download of the chosen days. */
export function AuditLog(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="audit" part={part} name="audit" title={t("audit.title")} t={t}>
      {(manage) => <Events part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function saveFile(events: OrganizationAuditExport): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(events, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `audit-${events.from}-${events.to}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function Events({ part, t }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("audit");
  const [days, setDays] = useState<OrganizationAuditFilter>({});
  const pages = usePages(
    async (cursor) => {
      const page = await api.listAuditEvents({ ...days, ...(cursor !== undefined ? { cursor } : {}) });
      return { items: page.events, nextCursor: page.nextCursor };
    },
    [api, days, revisions.audit],
  );
  const events = pages.items ?? [];
  return (
    <Section part={part} name="audit" title={t("audit.title")} t={t} change={change} {...readState(pages, pages.items !== null)}>
      <Form
        className="sigilen-org-filter"
        onSubmit={(value) => {
          const [from, to] = [value("from"), value("to")];
          setDays({ ...(from !== "" ? { from } : {}), ...(to !== "" ? { to } : {}) });
        }}
      >
        <Input label={t("audit.from")} name="from" type="date" />
        <Input label={t("audit.to")} name="to" type="date" />
        <ActionButton submit busy={pages.loading}>
          {t("audit.show")}
        </ActionButton>
        <ActionButton
          busy={change.busy}
          onClick={() =>
            void change.run(async () => ({ status: "done", value: await api.exportAuditEvents(days) }), {
              changes: [],
              reads: true,
              say: (exported) => {
                saveFile(exported);
                return exported.truncated ? { kind: "warning", text: t("audit.truncated") } : t("audit.exported");
              },
            })
          }
        >
          {t("audit.export")}
        </ActionButton>
      </Form>
      <div role="status">{events.length === 0 && !pages.loading ? t("audit.empty") : null}</div>
      {events.length === 0 ? null : (
        <table className="sigilen-org-table">
          <thead>
            <tr>
              <th scope="col">{t("audit.time")}</th>
              <th scope="col">{t("audit.event")}</th>
              <th scope="col">{t("audit.outcome")}</th>
              <th scope="col">{t("audit.actor")}</th>
              <th scope="col">{t("audit.target")}</th>
            </tr>
          </thead>
          <tbody>
            {events.map(({ id, timestamp, type, outcome, actorId, userId, targetId }) => (
              <tr key={id}>
                <td>
                  <When at={timestamp} />
                </td>
                <td>{type}</td>
                <td data-status={outcome}>{outcome}</td>
                <td>{actorId}</td>
                <td>{targetId ?? userId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <MoreButton pages={pages} t={t} />
    </Section>
  );
}
