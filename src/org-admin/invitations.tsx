import { useAdminContext, useOrganizationApi } from "./context.js";
import { ActionButton, ConfirmButton, Gate, Input, MoreButton, readState, Section, useTranslate, When, type Inner, type PartProps } from "./parts.js";
import { useChange } from "./use-change.js";
import { useLoad, usePages } from "./use-load.js";

/** Invites one person, with the roles the caller may hand out. */
export function InviteMember(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="members" part={part} name="invite" title={t("invitations.inviteTitle")} t={t}>
      {(manage) => (manage ? <Invite part={part} t={t} manage={manage} /> : null)}
    </Gate>
  );
}

function Invite({ part, t }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("members");
  const read = useLoad(() => api.listAssignableRoles(), [api, revisions.roles]);
  const roles = read.data ?? [];
  return (
    <Section part={part} name="invite" title={t("invitations.inviteTitle")} t={t} change={change} {...readState(read, read.data !== null)}>
      <form
        className="sigilen-org-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const email = String(data.get("email") ?? "").trim();
          const result = await change.run(() => api.invite({ email, roleIds: data.getAll("role").map(String) }), {
            say: ({ emailSent }) =>
              emailSent ? t("invitations.sent", { email }) : { kind: "warning", text: t("invitations.notSent", { email }) },
          });
          if (result?.status === "done") form.reset();
        }}
      >
        <Input label={t("invitations.email")} name="email" type="email" required maxLength={254} />
        {roles.length === 0 ? null : (
          <fieldset>
            <legend>{t("invitations.roles")}</legend>
            {roles.map(({ id, name }) => (
              <label key={id}>
                <input type="checkbox" name="role" value={id} /> {name}
              </label>
            ))}
          </fieldset>
        )}
        <ActionButton submit busy={change.busy}>
          {t("invitations.send")}
        </ActionButton>
      </form>
    </Section>
  );
}

/** The invitations nobody has accepted yet. */
export function InvitationList(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="members" part={part} name="invitations" title={t("invitations.title")} t={t}>
      {(manage) => <Invitations part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Invitations({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("members");
  const pages = usePages(
    async (cursor) => {
      const page = await api.listInvitations(cursor !== undefined ? { cursor } : {});
      return { items: page.invitations, nextCursor: page.nextCursor };
    },
    [api, revisions.members],
  );
  return (
    <Section part={part} name="invitations" title={t("invitations.title")} t={t} change={change} {...readState(pages, pages.items !== null)}>
      {pages.items?.length === 0 ? <p>{t("invitations.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {pages.items?.map(({ id, email, expiresAt }) => (
          <li key={id}>
            <span>
              {email}, {t("invitations.expires")} <When at={expiresAt} />
            </span>
            {manage ? (
              <ConfirmButton
                busy={change.busy}
                label={t("invitations.revoke", { email })}
                question={t("invitations.confirmRevoke", { email })}
                t={t}
                onConfirm={() => void change.run(() => api.revokeInvitation(id), { say: () => t("invitations.revoked") })}
              >
                {t("invitations.revokeAction")}
              </ConfirmButton>
            ) : null}
          </li>
        ))}
      </ul>
      <MoreButton pages={pages} t={t} />
    </Section>
  );
}
