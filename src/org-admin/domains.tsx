import type { OrganizationDomainCheck } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ActionButton, ConfirmButton, Form, Gate, Input, readState, Section, useTranslate, type Inner, type PartProps } from "./parts.js";
import { named, type OrganizationAdminTextKey } from "./text.js";
import { useChange } from "./use-change.js";
import { useLoad } from "./use-load.js";

const CHECKED: Readonly<Record<OrganizationDomainCheck, OrganizationAdminTextKey>> = {
  verified: "domains.verified",
  not_verified: "domains.notVerified",
  taken: "domains.taken",
  dns_unavailable: "domains.dnsUnavailable",
};

/** Claim a domain, prove it with a TXT record, remove it. */
export function DomainList(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="domains" part={part} name="domains" title={t("domains.title")} t={t}>
      {(manage) => <Domains part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Domains({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("domains");
  const read = useLoad(() => api.listDomains(), [api, revisions.domains]);
  return (
    <Section part={part} name="domains" title={t("domains.title")} t={t} change={change} {...readState(read, read.data !== null)}>
      {read.data?.length === 0 ? <p>{t("domains.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {read.data?.map(({ id, domain, status, txtRecord, verifiedAt }) => (
          <li key={id}>
            <span>
              <strong>{domain}</strong> <span data-status={status}>{named(t, "domains.status.", status)}</span>
            </span>
            {verifiedAt === null || status !== "verified" ? (
              <div className="sigilen-org-record">
                <p>{t("domains.recordHint", { domain })}</p>
                <dl>
                  <dt>{t("domains.recordName")}</dt>
                  <dd>
                    <code>{txtRecord.name}</code>
                  </dd>
                  <dt>{t("domains.recordValue")}</dt>
                  <dd>
                    <code>{txtRecord.value}</code>
                  </dd>
                </dl>
              </div>
            ) : null}
            {manage ? (
              <>
                <ActionButton
                  busy={change.busy}
                  label={t("domains.verify", { domain })}
                  onClick={() =>
                    void change.run(() => api.verifyDomain(id), {
                      say: (outcome) => (outcome === "verified" ? t(CHECKED[outcome]) : { kind: "warning", text: t(CHECKED[outcome]) }),
                    })
                  }
                >
                  {t("domains.verifyAction")}
                </ActionButton>
                <ConfirmButton
                  busy={change.busy}
                  label={t("domains.remove", { domain })}
                  question={t("domains.confirmRemove", { domain })}
                  t={t}
                  onConfirm={() => void change.run(() => api.removeDomain(id), { say: () => t("domains.removed") })}
                >
                  {t("remove")}
                </ConfirmButton>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      {manage ? (
        <Form
          className="sigilen-org-form"
          onSubmit={async (value, form) => {
            const result = await change.run(() => api.claimDomain(value("domain")), { say: () => t("domains.claimed") });
            if (result?.status === "done") form.reset();
          }}
        >
          <Input label={t("domains.domain")} name="domain" required maxLength={253} />
          <ActionButton submit busy={change.busy}>
            {t("domains.claim")}
          </ActionButton>
        </Form>
      ) : null}
    </Section>
  );
}
