import { useState } from "react";
import type { OrganizationMember } from "@sigilen/auth";
import { useAdminContext } from "./context.js";
import {
  ActionButton,
  ConfirmButton,
  Form,
  Gate,
  HandoffButton,
  Input,
  MoreButton,
  readState,
  Section,
  Select,
  useTranslate,
  When,
  type Inner,
  type PartProps,
} from "./parts.js";
import { useChange } from "./use-change.js";
import { useLoad, usePages } from "./use-load.js";

export interface MemberListProps extends PartProps {
  /** With it, each name is a button, for example to show `<MemberDetail>`. */
  readonly onSelect?: (member: OrganizationMember) => void;
}

function nameOf({ email, username, userId }: OrganizationMember): string {
  return email ?? username ?? userId;
}

/** Search, and page by page in the order they joined. */
export function MemberList({ onSelect, ...part }: MemberListProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="members" part={part} name="members" title={t("members.title")} t={t}>
      {(manage) => <Members part={part} t={t} manage={manage} onSelect={onSelect} />}
    </Gate>
  );
}

function Members({ part, t, onSelect }: Inner & Pick<MemberListProps, "onSelect">) {
  const { api, revisions } = useAdminContext();
  const [{ search, status }, setFilter] = useState<{ readonly search: string; readonly status: "" | OrganizationMember["status"] }>({ search: "", status: "" });
  const pages = usePages(
    async (cursor) => {
      const page = await api.listMembers({ search, ...(status !== "" ? { status } : {}), ...(cursor !== undefined ? { cursor } : {}) });
      return { items: page.members, nextCursor: page.nextCursor };
    },
    [api, search, status, revisions.members],
  );
  const members = pages.items ?? [];
  return (
    <Section part={part} name="members" title={t("members.title")} t={t} {...readState(pages, pages.items !== null)}>
      <Form
        className="sigilen-org-filter"
        onSubmit={(value) => {
          const wanted = value("status");
          setFilter({ search: value("search"), status: wanted === "active" || wanted === "inactive" ? wanted : "" });
        }}
      >
        <Input label={t("members.search")} name="search" type="search" maxLength={120} />
        <Select
          label={t("members.status")}
          name="status"
          options={[
            { value: "", label: t("members.anyStatus") },
            { value: "active", label: t("members.active") },
            { value: "inactive", label: t("members.inactive") },
          ]}
        />
        <ActionButton submit busy={pages.loading}>
          {t("members.show")}
        </ActionButton>
      </Form>
      <div role="status">{members.length === 0 && !pages.loading ? t("members.empty") : null}</div>
      {members.length === 0 ? null : (
        <table className="sigilen-org-table">
          <thead>
            <tr>
              <th scope="col">{t("members.person")}</th>
              <th scope="col">{t("members.status")}</th>
              <th scope="col">{t("members.roles")}</th>
              <th scope="col">{t("members.joined")}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.userId}>
                <th scope="row">
                  {onSelect !== undefined ? (
                    <button type="button" className="sigilen-org-link" onClick={() => onSelect(member)}>
                      {nameOf(member)}
                    </button>
                  ) : (
                    nameOf(member)
                  )}
                </th>
                <td data-status={member.status}>{t(`members.${member.status}`)}</td>
                <td>{member.roles.map(({ name }) => name).join(", ") || t("members.noRoles")}</td>
                <td>
                  <When at={member.joinedAt} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <MoreButton pages={pages} t={t} />
    </Section>
  );
}

export interface MemberDetailProps extends PartProps {
  readonly userId: string;
  /** After the member was removed, for example to go back to the list. */
  readonly onRemoved?: () => void;
}

/** One member: status, roles and membership. */
export function MemberDetail({ userId, onRemoved, ...part }: MemberDetailProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="members" part={part} name="member" title={t("members.detailTitle")} t={t}>
      {(manage) => <Detail key={userId} part={part} t={t} manage={manage} userId={userId} onRemoved={onRemoved} />}
    </Gate>
  );
}

function Detail({ part, t, manage, userId, onRemoved }: Inner & Pick<MemberDetailProps, "userId" | "onRemoved">) {
  const { api, revisions } = useAdminContext();
  const change = useChange("members");
  const [removed, setRemoved] = useState(false);
  const read = useLoad(async () => {
    if (removed) return null;
    const [member, roles] = await Promise.all([api.getMember(userId), manage ? api.listAssignableRoles() : []]);
    return { member, assignable: roles.filter(({ id, assignable }) => assignable && !member.roles.some((role) => role.id === id)) };
  }, [api, manage, removed, revisions.members]);
  const { member, assignable } = read.data ?? { member: null, assignable: [] };
  const name = member === null ? "" : nameOf(member);
  return (
    <Section part={part} name="member" title={name || t("members.detailTitle")} t={t} change={change} {...readState(read, member !== null || removed)}>
      {member === null ? null : (
        <>
          <dl>
            <dt>{t("members.status")}</dt>
            <dd data-status={member.status}>{t(`members.${member.status}`)}</dd>
            <dt>{t("members.joined")}</dt>
            <dd>
              <When at={member.joinedAt} />
            </dd>
            <dt>{t("members.roles")}</dt>
            <dd>
              {member.roles.length === 0 ? t("members.noRoles") : null}
              <ul className="sigilen-org-list">
                {member.roles.map((role) => (
                  <li key={role.id}>
                    <span>{role.name}</span>
                    {manage ? (
                      <ActionButton
                        busy={change.busy}
                        label={t("members.removeRole", { role: role.name })}
                        onClick={() => void change.run(() => api.removeRole(userId, role.id), { say: () => t("members.roleRemoved") })}
                      >
                        {t("remove")}
                      </ActionButton>
                    ) : null}
                  </li>
                ))}
              </ul>
            </dd>
          </dl>
          {manage && assignable.length > 0 ? (
            <Form
              className="sigilen-org-form"
              onSubmit={(value) => void change.run(() => api.grantRole(userId, value("role")), { say: () => t("members.roleAdded") })}
            >
              <Select label={t("members.role")} name="role" options={assignable.map(({ id, name: label }) => ({ value: id, label }))} />
              <ActionButton submit busy={change.busy}>
                {t("members.addRole")}
              </ActionButton>
            </Form>
          ) : null}
          {manage ? (
            <div className="sigilen-org-actions">
              {member.status === "active" ? (
                <ConfirmButton
                  busy={change.busy}
                  question={t("members.confirmDeactivate", { name })}
                  t={t}
                  onConfirm={() => void change.run(() => api.setMemberStatus(userId, "inactive"), { say: () => t("members.deactivated") })}
                >
                  {t("members.deactivate")}
                </ConfirmButton>
              ) : (
                <ActionButton
                  busy={change.busy}
                  onClick={() => void change.run(() => api.setMemberStatus(userId, "active"), { say: () => t("members.activated") })}
                >
                  {t("members.activate")}
                </ActionButton>
              )}
              <ConfirmButton
                busy={change.busy}
                question={t("members.confirmRemove", { name })}
                t={t}
                onConfirm={async () => {
                  const result = await change.run(() => api.removeMember(userId), {
                    say: () => {
                      setRemoved(true);
                      return t("members.removed");
                    },
                  });
                  if (result?.status === "done") onRemoved?.();
                }}
              >
                {t("members.remove")}
              </ConfirmButton>
            </div>
          ) : null}
        </>
      )}
    </Section>
  );
}

export interface MemberSupportMenuProps extends PartProps {
  readonly userId: string;
}

/** What an administrator can do for a member who is locked out. Shows only what the server offers for this member. */
export function MemberSupportMenu({ userId, ...part }: MemberSupportMenuProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="members" part={part} name="member-support" title={t("support.title")} t={t}>
      {(manage) => (manage ? <Support key={userId} part={part} t={t} manage={manage} userId={userId} /> : null)}
    </Gate>
  );
}

function Support({ part, t, userId }: Inner & { readonly userId: string }) {
  const { api, revisions } = useAdminContext();
  const change = useChange("members");
  const read = useLoad(() => api.getMemberSupport(userId), [api, revisions.members]);
  const offers = read.data ?? {};
  const nothing = !Object.values(offers).some(({ allowed }) => allowed);
  return (
    <Section part={part} name="member-support" title={t("support.title")} t={t} change={change} {...readState(read, read.data !== null)}>
      {nothing ? <p>{t("support.empty")}</p> : null}
      <div className="sigilen-org-actions">
        {offers.password_reset?.allowed === true ? (
          <ConfirmButton
            busy={change.busy}
            question={t("support.confirmPasswordReset")}
            t={t}
            onConfirm={() => void change.run(() => api.sendPasswordReset(userId), { changes: [], say: () => t("support.passwordResetSent") })}
          >
            {t("support.password_reset")}
          </ConfirmButton>
        ) : null}
        {offers.end_sessions?.allowed === true ? (
          <ConfirmButton
            busy={change.busy}
            question={t("support.confirmEndSessions")}
            t={t}
            onConfirm={() =>
              void change.run(() => api.endSessions(userId), {
                changes: [],
                say: ({ scope }) => t(scope === "everything" ? "support.sessionsEnded" : "support.organizationSessionsEnded"),
              })
            }
          >
            {t("support.end_sessions")}
          </ConfirmButton>
        ) : null}
        {offers.reset_second_factor?.allowed === true ? <HandoffButton section="members" label={t("support.reset_second_factor")} t={t} /> : null}
      </div>
    </Section>
  );
}
