import type { OrganizationConnection } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ConfirmButton, Gate, HandoffButton, readState, Section, useDay, useTranslate, When, type Inner, type PartProps } from "./parts.js";
import type { Translate } from "./text.js";
import { useChange } from "./use-change.js";
import { useLoad } from "./use-load.js";

/** Whether single sign-on works. Every change is made in the hosted portal. */
export function SsoStatus(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="sso" part={part} name="sso" title={t("sso.title")} t={t}>
      {(manage) => <Connections part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function testText(test: OrganizationConnection["test"], t: Translate, day: (at: number) => string): string {
  if (test === null) return t("sso.notTested");
  return test.passed && test.testedAt !== null ? t("sso.testPassed", { date: day(test.testedAt) }) : t("sso.testFailed");
}

function Connections({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const day = useDay();
  const read = useLoad(async () => {
    const connections = await api.listConnections();
    return Promise.all(connections.map(async (connection) => ({ ...connection, change: await api.getConnectionChange(connection) })));
  }, [api, revisions.sso]);
  return (
    <Section part={part} name="sso" title={t("sso.title")} t={t} {...readState(read, read.data !== null)}>
      {read.data?.length === 0 ? <p>{t("sso.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {read.data?.map(({ id, kind, name, enabled, test, change }) => (
          <li key={`${kind}:${id}`}>
            <span>
              <strong>{name}</strong> {kind === "saml" ? "SAML" : "OpenID Connect"}{" "}
              <span data-status={enabled ? "on" : "off"}>{t(enabled ? "sso.enabled" : "sso.disabled")}</span>
            </span>
            <p>{testText(test, t, day)}</p>
            {change !== null ? <p>{t("sso.change", { state: change.state })}</p> : null}
          </li>
        ))}
      </ul>
      {manage ? <HandoffButton section="sso" label={t("sso.manage")} t={t} /> : null}
    </Section>
  );
}

/** The directories that create members, and their tokens. A new token is made and shown in the hosted portal. */
export function ProvisioningStatus(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="scim" part={part} name="provisioning" title={t("scim.title")} t={t}>
      {(manage) => <Provisioning part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Provisioning({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const day = useDay();
  const change = useChange("scim");
  const read = useLoad(() => api.getProvisioning(), [api, revisions.scim]);
  const directories = read.data?.directories ?? [];
  return (
    <Section part={part} name="provisioning" title={t("scim.title")} t={t} change={change} {...readState(read, read.data !== null)}>
      {directories.length === 0 ? <p>{t("scim.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {directories.map((directory) => (
          <li key={directory.id}>
            <span>
              <strong>{directory.name}</strong>{" "}
              <span data-status={directory.enabled ? "on" : "off"}>{t(directory.enabled ? "scim.enabled" : "scim.disabled")}</span>
            </span>
            <dl>
              <dt>{t("scim.address")}</dt>
              <dd>
                <code>{directory.baseUrl}</code>
              </dd>
              <dt>{t("scim.lastActivity")}</dt>
              <dd>{directory.lastActivityAt === null ? t("never") : <When at={directory.lastActivityAt} />}</dd>
              <dt>{t("scim.tokens")}</dt>
              <dd>
                {directory.tokens.length === 0 ? t("scim.noTokens") : null}
                <ul className="sigilen-org-list">
                  {directory.tokens.map(({ id, description, status, createdAt, expiresAt }) => {
                    const token = description || t("scim.tokenNamed", { date: day(createdAt) });
                    return (
                      <li key={id}>
                        <span>
                          {token}, <span data-status={status}>{t(`scim.token.${status}`)}</span>
                          {status === "active" && expiresAt !== null ? `, ${t("scim.tokenExpires", { date: day(expiresAt) })}` : null}
                        </span>
                        {manage && status === "active" ? (
                          <ConfirmButton
                            busy={change.busy}
                            label={t("scim.revoke", { token })}
                            question={t("scim.confirmRevoke", { token })}
                            t={t}
                            onConfirm={() => void change.run(() => api.revokeProvisioningToken(id), { say: () => t("scim.revoked") })}
                          >
                            {t("scim.revokeAction")}
                          </ConfirmButton>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </dl>
          </li>
        ))}
      </ul>
      {manage ? <HandoffButton section="scim" label={t("scim.manage")} t={t} /> : null}
    </Section>
  );
}
