import { useState } from "react";
import type { OrganizationSecurityPolicy, OrganizationSecurityUpdate } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ActionButton, Gate, readState, Section, useTranslate, type Inner, type PartProps } from "./parts.js";
import { named, type Translate } from "./text.js";
import { useChange, type UseChangeResult } from "./use-change.js";
import { useLoad } from "./use-load.js";

/** How members sign in, within what the application's administrator leaves open. */
export function SecurityPolicy(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="security" part={part} name="security" title={t("security.title")} t={t}>
      {(manage) => <Security part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Security({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("security");
  const read = useLoad(() => api.getSecurityPolicy(), [api, revisions.security]);
  const policy = read.data;
  return (
    <Section part={part} name="security" title={t("security.title")} t={t} change={change} {...readState(read, policy !== null)}>
      {policy === null ? null : (
        <SecurityForm
          key={JSON.stringify(policy)}
          policy={policy}
          t={t}
          disabled={!manage}
          busy={change.busy}
          save={(update) => void change.run(() => api.updateSecurityPolicy(update), { say: () => t("security.saved") })}
        />
      )}
    </Section>
  );
}

interface SecurityFormProps extends Pick<UseChangeResult, "busy"> {
  readonly policy: OrganizationSecurityPolicy;
  readonly t: Translate;
  readonly disabled: boolean;
  save(update: OrganizationSecurityUpdate): void;
}

function SecurityForm({ policy, t, disabled, busy, save }: SecurityFormProps) {
  const { limits, exclusionCandidates } = policy;
  const before = policy.allowedMethods ?? limits.allowedMethods;
  // A method in use that the tenant has closed since stays visible, so that it can be taken out.
  const offered = [...new Set([...limits.allowedMethods, ...before])];
  const [methods, setMethods] = useState(before);
  const [mfa, setMfa] = useState(policy.mfaRequired);
  const [sso, setSso] = useState(policy.ssoEnforced);
  const [excluded, setExcluded] = useState(policy.excludedUserIds);
  const [nobody, setNobody] = useState(false);

  const toggled = (all: readonly string[], one: string): readonly string[] => (all.includes(one) ? all.filter((item) => item !== one) : [...all, one]);
  const same = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((item) => right.includes(item));

  return (
    <form
      className="sigilen-org-form"
      onSubmit={(event) => {
        event.preventDefault();
        save({
          ...(same(methods, before) ? {} : { allowedMethods: methods }),
          ...(mfa === policy.mfaRequired ? {} : { mfaRequired: mfa }),
          ...(sso === policy.ssoEnforced ? {} : { ssoEnforced: sso }),
          ...(same(excluded, policy.excludedUserIds) ? {} : { excludedUserIds: excluded }),
          ...(sso && excluded.length === 0 && nobody ? { withoutExclusions: true } : {}),
        });
      }}
    >
      <fieldset disabled={disabled}>
        <legend>{t("security.methods")}</legend>
        {offered.map((method) => (
          <label key={method}>
            <input type="checkbox" checked={methods.includes(method)} onChange={() => setMethods(toggled(methods, method))} />{" "}
            {named(t, "security.method.", method)}
          </label>
        ))}
      </fieldset>
      <fieldset disabled={disabled}>
        <label>
          <input type="checkbox" checked={mfa} disabled={limits.mfaRequired && mfa} onChange={() => setMfa(!mfa)} /> {t("security.mfa")}
        </label>
        {limits.mfaRequired ? <p>{t("security.mfaFloor")}</p> : null}
        {limits.mayEnforceSso || sso ? (
          <label>
            <input type="checkbox" checked={sso} onChange={() => setSso(!sso)} /> {t("security.sso")}
          </label>
        ) : null}
      </fieldset>
      {sso ? (
        <fieldset disabled={disabled}>
          <legend>{t("security.exclusions")}</legend>
          {exclusionCandidates.map(({ userId, email, username }) => (
            <label key={userId}>
              <input type="checkbox" checked={excluded.includes(userId)} onChange={() => setExcluded(toggled(excluded, userId))} />{" "}
              {email ?? username ?? userId}
            </label>
          ))}
          {excluded.length === 0 ? (
            <label>
              <input type="checkbox" checked={nobody} onChange={() => setNobody(!nobody)} /> {t("security.withoutExclusions")}
            </label>
          ) : null}
        </fieldset>
      ) : null}
      {disabled ? null : (
        <ActionButton submit busy={busy}>
          {t("save")}
        </ActionButton>
      )}
    </form>
  );
}
