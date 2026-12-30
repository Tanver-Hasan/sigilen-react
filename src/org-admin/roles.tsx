import { useState } from "react";
import type { OrganizationRole } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ActionButton, ConfirmButton, Form, Gate, Input, readState, Section, useTranslate, type Inner, type PartProps } from "./parts.js";
import { useChange } from "./use-change.js";
import { useLoad } from "./use-load.js";

/** The organization's own roles: create, rename, delete. */
export function RoleList(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="roles" part={part} name="roles" title={t("roles.title")} t={t}>
      {(manage) => <Roles part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Roles({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("roles");
  const [renaming, setRenaming] = useState<string | null>(null);
  const read = useLoad(() => api.listRoles(), [api, revisions.roles]);

  const editor = (role: OrganizationRole) => (
    <Form
      className="sigilen-org-form"
      onSubmit={async (value) => {
        const result = await change.run(() => api.updateRole(role.id, { name: value("name") }), {
          changes: ["roles", "members"],
          say: () => t("roles.renamed"),
        });
        if (result !== null) setRenaming(null);
      }}
    >
      <Input label={t("roles.renameRole", { role: role.name })} name="name" required maxLength={120} defaultValue={role.name} autoFocus />
      <ActionButton submit busy={change.busy}>
        {t("save")}
      </ActionButton>
      <ActionButton busy={false} onClick={() => setRenaming(null)}>
        {t("cancel")}
      </ActionButton>
    </Form>
  );

  return (
    <Section part={part} name="roles" title={t("roles.title")} t={t} change={change} {...readState(read, read.data !== null)}>
      {read.data?.length === 0 ? <p>{t("roles.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {read.data?.map((role) => (
          <li key={role.id}>
            {renaming === role.id ? (
              editor(role)
            ) : (
              <>
                <span>
                  <strong>{role.name}</strong> <code>{role.slug}</code>
                  {role.description !== null ? <> {role.description}</> : null}
                  {role.isDefault ? <em> {t("roles.default")}</em> : null}
                  {role.isAdminRole ? <em> {t("roles.admin")}</em> : null}
                </span>
                {manage ? (
                  <>
                    <ActionButton busy={change.busy} label={t("roles.renameRole", { role: role.name })} onClick={() => setRenaming(role.id)}>
                      {t("roles.rename")}
                    </ActionButton>
                    <ConfirmButton
                      busy={change.busy}
                      label={t("roles.delete", { role: role.name })}
                      question={t("roles.confirmDelete", { role: role.name })}
                      t={t}
                      onConfirm={() =>
                        void change.run(() => api.deleteRole(role.id), { changes: ["roles", "members"], say: () => t("roles.deleted") })
                      }
                    >
                      {t("delete")}
                    </ConfirmButton>
                  </>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>
      {manage ? (
        <Form
          className="sigilen-org-form"
          onSubmit={async (value, form) => {
            const result = await change.run(
              () => api.createRole({ name: value("name"), slug: value("slug"), description: value("description") }),
              { say: () => t("roles.created") },
            );
            if (result?.status === "done") form.reset();
          }}
        >
          <Input label={t("roles.name")} name="name" required maxLength={120} />
          <Input label={t("roles.slug")} name="slug" required maxLength={64} pattern="org-[a-z0-9][a-z0-9\-]*" hint={t("roles.slugHint")} />
          <Input label={t("roles.description")} name="description" maxLength={500} />
          <ActionButton submit busy={change.busy}>
            {t("roles.create")}
          </ActionButton>
        </Form>
      ) : null}
    </Section>
  );
}
