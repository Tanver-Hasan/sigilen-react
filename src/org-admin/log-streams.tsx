import type { OrganizationLogStreamKind } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { ActionButton, ConfirmButton, Form, Gate, Input, readState, Section, Select, useTranslate, When, type Inner, type PartProps } from "./parts.js";
import { named } from "./text.js";
import { useChange } from "./use-change.js";
import { useLoad } from "./use-load.js";

const KINDS: readonly OrganizationLogStreamKind[] = ["webhook", "datadog", "splunk_hec"];

/** Where the organization's audit events are sent. */
export function LogStreams(part: PartProps) {
  const t = useTranslate(part.text);
  return (
    <Gate section="log_streams" part={part} name="log-streams" title={t("logStreams.title")} t={t}>
      {(manage) => <Streams part={part} t={t} manage={manage} />}
    </Gate>
  );
}

function Streams({ part, t, manage }: Inner) {
  const { revisions } = useAdminContext();
  const api = useOrganizationApi();
  const change = useChange("log_streams");
  const read = useLoad(() => api.listLogStreams(), [api, revisions.log_streams]);
  return (
    <Section part={part} name="log-streams" title={t("logStreams.title")} t={t} change={change} {...readState(read, read.data !== null)}>
      {read.data?.length === 0 ? <p>{t("logStreams.empty")}</p> : null}
      <ul className="sigilen-org-list">
        {read.data?.map(({ id, kind, endpoint, lastAttemptAt, lastError }) => (
          <li key={id}>
            <span>
              <strong>{named(t, "logStreams.kind.", kind)}</strong> <code>{endpoint}</code>
            </span>
            <dl>
              <dt>{t("logStreams.lastDelivery")}</dt>
              <dd>{lastAttemptAt === null ? t("never") : <When at={lastAttemptAt} />}</dd>
              {lastError !== null ? (
                <>
                  <dt>{t("logStreams.lastError")}</dt>
                  <dd>{lastError}</dd>
                </>
              ) : null}
            </dl>
            {manage ? (
              <ConfirmButton
                busy={change.busy}
                label={t("logStreams.delete", { endpoint })}
                question={t("logStreams.confirmDelete", { endpoint })}
                t={t}
                onConfirm={() => void change.run(() => api.deleteLogStream(id), { say: () => t("logStreams.deleted") })}
              >
                {t("delete")}
              </ConfirmButton>
            ) : null}
          </li>
        ))}
      </ul>
      {manage ? (
        <Form
          className="sigilen-org-form"
          onSubmit={async (value, form) => {
            const kind = KINDS.find((item) => item === value("kind")) ?? "webhook";
            const result = await change.run(() => api.createLogStream({ kind, endpoint: value("endpoint"), secret: value("secret") }), {
              say: () => t("logStreams.created"),
            });
            if (result?.status === "done") form.reset();
            // The secret does not stay in the page until the change is approved.
            const secret = form.elements.namedItem("secret");
            if (result?.status === "approval_required" && secret instanceof HTMLInputElement) secret.value = "";
          }}
        >
          <Select label={t("logStreams.kind")} name="kind" options={KINDS.map((kind) => ({ value: kind, label: t(`logStreams.kind.${kind}`) }))} />
          <Input label={t("logStreams.endpoint")} name="endpoint" type="url" required maxLength={2048} />
          <Input label={t("logStreams.secret")} name="secret" type="password" required minLength={8} maxLength={512} hint={t("logStreams.secretHint")} />
          <ActionButton submit busy={change.busy}>
            {t("logStreams.create")}
          </ActionButton>
        </Form>
      ) : null}
    </Section>
  );
}
