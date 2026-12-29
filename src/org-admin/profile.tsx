import type { OrganizationContact, OrganizationOverview } from "@sigilen/auth";
import { useAdminContext } from "./context.js";
import { ActionButton, ConfirmButton, Form, Gate, Input, Section, Select, useTranslate, type Inner, type PartProps } from "./parts.js";
import { useChange } from "./use-change.js";

/** The organization's name, and who is told about changes to its sign-in. */
export function OrganizationProfile(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="profile" part={part} name="profile" title={t("profile.title")} t={t}>
      {(manage, overview) => <Profile part={part} t={t} manage={manage} overview={overview} />}
    </Gate>
  );
}

function Profile({ part, t, manage, overview }: Inner & { readonly overview: OrganizationOverview }) {
  const { api, loading } = useAdminContext();
  const change = useChange("profile");
  const contactKinds = (["technical", "security"] as const).map((kind) => ({ value: kind, label: t(`profile.contact.${kind}`) }));
  const Subtitle = `h${Math.min((part.headingLevel ?? 2) + 1, 6)}` as "h2" | "h3" | "h4" | "h5" | "h6";
  return (
    <Section part={part} name="profile" title={t("profile.title")} t={t} loading={loading} ready change={change}>
      <dl>
        <dt>{t("profile.identifier")}</dt>
        <dd>
          <code>{overview.name}</code>
        </dd>
        {manage ? null : (
          <>
            <dt>{t("profile.name")}</dt>
            <dd>{overview.displayName}</dd>
          </>
        )}
      </dl>
      {manage ? (
        <Form
          className="sigilen-org-form"
          onSubmit={(value) => void change.run(() => api.updateProfile({ displayName: value("displayName") }), { say: () => t("saved") })}
        >
          <Input key={overview.displayName} label={t("profile.name")} name="displayName" required maxLength={120} defaultValue={overview.displayName} />
          <ActionButton submit busy={change.busy}>
            {t("save")}
          </ActionButton>
        </Form>
      ) : null}

      <Subtitle className="sigilen-org-subtitle">{t("profile.contacts")}</Subtitle>
      <p>{t("profile.contactsHint")}</p>
      {overview.contacts.length === 0 ? <p>{t("profile.noContacts")}</p> : null}
      <ul className="sigilen-org-list">
        {overview.contacts.map((contact) => (
          <li key={`${contact.kind}:${contact.email}`}>
            <span>
              {contact.name !== null ? `${contact.name}, ` : ""}
              {contact.email} ({t(`profile.contact.${contact.kind}`)})
            </span>
            {manage ? (
              <ConfirmButton
                busy={change.busy}
                label={t("profile.removeContact", { email: contact.email })}
                question={t("profile.confirmRemoveContact", { email: contact.email })}
                t={t}
                onConfirm={() => void change.run(() => api.removeContact(contact), { say: () => t("profile.contactRemoved") })}
              >
                {t("remove")}
              </ConfirmButton>
            ) : null}
          </li>
        ))}
      </ul>
      {manage ? (
        <Form
          className="sigilen-org-form"
          onSubmit={async (value, form) => {
            const kind: OrganizationContact["kind"] = value("kind") === "security" ? "security" : "technical";
            const result = await change.run(() => api.addContact({ kind, email: value("email"), name: value("name") }), {
              say: () => t("profile.contactAdded"),
            });
            if (result !== null) form.reset();
          }}
        >
          <Select label={t("profile.contactKind")} name="kind" options={contactKinds} />
          <Input label={t("profile.contactEmail")} name="email" type="email" required maxLength={254} />
          <Input label={t("profile.contactName")} name="name" maxLength={120} />
          <ActionButton submit busy={change.busy}>
            {t("profile.addContact")}
          </ActionButton>
        </Form>
      ) : null}
    </Section>
  );
}
