import type { OrganizationAgentGrant } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ConfirmButton, Gate, MoreButton, readState, Section, useTranslate, When, type Inner, type PartProps } from "./parts.js";
import { useChange } from "./use-change.js";
import { usePages } from "./use-load.js";

/** What members let agents do in their name, and a way to stop one of these permissions. */
export function AgentGrants(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="agents" part={part} name="agents" title={t("agents.title")} t={t}>
      {(manage) => <Grants part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Grants({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("agents");
  const pages = usePages(
    async (cursor) => {
      const page = await api.listAgentGrants(cursor !== undefined ? { cursor } : {});
      return { items: page.grants, nextCursor: page.nextCursor };
    },
    [api, revisions.agents],
  );
  const row = ({ id, agent, member, scopes, createdAt, expiresAt, givenForOrganization }: OrganizationAgentGrant) => {
    const names = { agent: agent.purpose || agent.id, member: member.email ?? member.userId };
    return (
      <li key={id}>
        <span>
          <strong>{names.agent}</strong> {agent.platform}
        </span>
        <dl>
          <dt>{t("agents.member")}</dt>
          <dd>{names.member}</dd>
          <dt>{t("agents.scopes")}</dt>
          <dd>{scopes.join(", ")}</dd>
          <dt>{t("agents.created")}</dt>
          <dd>
            <When at={createdAt} />
          </dd>
          {expiresAt !== null ? (
            <>
              <dt>{t("agents.expires")}</dt>
              <dd>
                <When at={expiresAt} />
              </dd>
            </>
          ) : null}
        </dl>
        {givenForOrganization ? null : <p>{t("agents.noOrganization")}</p>}
        {manage ? (
          <ConfirmButton
            busy={change.busy}
            label={t("agents.stop", names)}
            question={t("agents.confirmStop", names)}
            t={t}
            onConfirm={() => void change.run(() => api.stopAgentGrant(id), { say: () => t("agents.stopped") })}
          >
            {t("agents.stopAction")}
          </ConfirmButton>
        ) : null}
      </li>
    );
  };
  return (
    <Section part={part} name="agents" title={t("agents.title")} t={t} change={change} {...readState(pages, pages.items !== null)}>
      <p>{t("agents.hint")}</p>
      {pages.items?.length === 0 ? <p>{t(pages.hasMore ? "agents.unfinished" : "agents.empty")}</p> : null}
      <ul className="sigilen-org-list">{pages.items?.map(row)}</ul>
      <MoreButton pages={pages} t={t} />
    </Section>
  );
}
