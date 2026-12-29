import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from "react";
import type { OrganizationOverview, OrganizationPortalSection, OrganizationSection, StepUpChallenge } from "@sigilen/auth";
import { useAdminContext, useOrganizationApi } from "./context.js";
import { errorText, outcomeOf, type Outcome } from "./outcome.js";
import { translator, type OrganizationAdminText, type Translate } from "./text.js";
import type { UseChangeResult } from "./use-change.js";

export interface PartProps {
  /** Added to the part's own class. */
  readonly className?: string;
  /** Of the part's title. Default 2. */
  readonly headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Sentences for this part only, before the ones of the provider. */
  readonly text?: OrganizationAdminText;
}

/** What a part hands to the component behind its gate. */
export interface Inner {
  readonly part: PartProps;
  readonly t: Translate;
  readonly manage: boolean;
}

export function useTranslate(text: OrganizationAdminText | undefined): Translate {
  return translator(useAdminContext().text, text);
}

interface GateProps extends Pick<SectionProps, "part" | "name" | "title" | "t"> {
  /** Null: for everyone who administers the organization. */
  readonly section: OrganizationSection | null;
  readonly children: (manage: boolean, overview: OrganizationOverview) => ReactNode;
}

/** Shows and reads nothing that the server would refuse. */
export function Gate({ section, children, ...frame }: GateProps) {
  const { overview, loading } = useAdminContext();
  if (overview === null) return loading ? <Section {...frame} loading ready={false} /> : null;
  const access = section === null ? "view" : overview.sections[section];
  return access === undefined ? null : <>{children(access === "manage", overview)}</>;
}

interface SectionProps {
  readonly part: PartProps;
  /** The last word of the class names: `sigilen-org-<name>`. */
  readonly name: string;
  readonly title: string;
  readonly t: Translate;
  readonly loading: boolean;
  /** Something is on screen already, so that reading again shows no placeholder. */
  readonly ready: boolean;
  readonly error?: unknown;
  readonly retry?: () => void;
  readonly change?: UseChangeResult;
  readonly children?: ReactNode;
}

/** What `Section` needs of a list or a value that is read. */
export function readState({ loading, error, reload }: { readonly loading: boolean; readonly error: unknown; reload(): void }, ready: boolean) {
  return { loading, error, retry: reload, ready };
}

/** A part's frame: title, what became of the last change, and loading, error or content. */
export function Section({ part, name, title, t, loading, ready, error = null, retry, change, children }: SectionProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<Element | null>(null);
  // The button of a row that is gone took the focus with it: go on from the title, not from the top of the page.
  useEffect(() => {
    if (focused.current !== null && !focused.current.isConnected && document.activeElement === document.body) {
      focused.current = null;
      heading.current?.focus();
    }
  });
  const Heading = `h${part.headingLevel ?? 2}` as const;
  return (
    <section
      className={classes(`sigilen-org-${name}`, part.className)}
      data-sigilen-org=""
      aria-labelledby={id}
      aria-busy={loading || change?.busy === true}
      onFocus={(event: FocusEvent) => {
        focused.current = event.target;
      }}
    >
      <Heading id={id} ref={heading} tabIndex={-1} className="sigilen-org-title">
        {title}
      </Heading>
      {change !== undefined ? <OutcomeMessage outcome={change.outcome} confirmSignIn={change.confirmSignIn} t={t} /> : null}
      <div role="status" className="sigilen-org-loading">
        {loading && !ready ? t("loading") : null}
      </div>
      {error !== null ? <ErrorMessage error={error} t={t} retry={retry} /> : null}
      {ready ? children : null}
    </section>
  );
}

/** Two live regions that are always there: a region that appears together with its text is often not read out. */
function OutcomeMessage({ outcome, confirmSignIn, t }: { readonly outcome: Outcome | null; readonly t: Translate } & Pick<UseChangeResult, "confirmSignIn">) {
  const urgent = outcome !== null && ["error", "warning", "unknown", "organizationChanged"].includes(outcome.kind);
  const content = outcome === null ? null : <OutcomeText outcome={outcome} t={t} />;
  return (
    <div className="sigilen-org-outcome" data-kind={outcome?.kind}>
      <div role="status">{urgent ? null : content}</div>
      <div role="alert">{urgent ? content : null}</div>
      {outcome?.kind === "signIn" ? <SignInButton challenge={outcome.challenge} confirm={confirmSignIn} t={t} /> : null}
      {outcome?.kind === "handoff" ? <HandoffButton section={outcome.section} label={t("handoffAction")} t={t} /> : null}
      {outcome?.kind === "organizationChanged" ? <ReloadButton t={t} /> : null}
    </div>
  );
}

function OutcomeText({ outcome, t }: { readonly outcome: Outcome; readonly t: Translate }) {
  switch (outcome.kind) {
    case "done":
    case "warning":
      return outcome.text;
    case "approval":
      return t("approvalRequired");
    case "signIn":
      return t(outcome.challenge === null ? "sessionEnded" : "signInAgain");
    case "repeat":
      return t("repeatAction");
    case "handoff":
      return t("handoffRequired");
    case "unknown":
      return t("unknownResult");
    case "organizationChanged":
      return t("organizationChanged");
    case "error":
      return errorText(outcome.error, t);
  }
}

function SignInButton({ challenge, confirm, t }: { readonly challenge: StepUpChallenge | null; readonly t: Translate; confirm(challenge: StepUpChallenge | null): void }) {
  return (
    <button type="button" className="sigilen-org-button" onClick={() => confirm(challenge)}>
      {t(challenge === null ? "sessionEndedAction" : "signInAgainAction")}
    </button>
  );
}

function ReloadButton({ t, also }: { readonly t: Translate; readonly also?: (() => void) | undefined }) {
  const { reload } = useAdminContext();
  return (
    <button
      type="button"
      className="sigilen-org-button"
      onClick={() => {
        reload();
        also?.();
      }}
    >
      {t("organizationChangedAction")}
    </button>
  );
}

/** Something could not be read. */
export function ErrorMessage({ error, t, retry }: { readonly error: unknown; readonly t: Translate; readonly retry?: (() => void) | undefined }) {
  const { signIn } = useAdminContext();
  const [failure, setFailure] = useState<unknown>(null);
  const outcome = outcomeOf(failure ?? error, "overview");
  return (
    <div className="sigilen-org-error" data-sigilen-org="">
      <p role="alert">
        <OutcomeText outcome={outcome} t={t} />
      </p>
      {outcome.kind === "signIn" ? (
        <SignInButton
          challenge={outcome.challenge}
          confirm={(challenge) => {
            signIn(challenge).then((done) => {
              if (done) retry?.();
            }, setFailure);
          }}
          t={t}
        />
      ) : outcome.kind === "handoff" ? (
        <HandoffButton section={outcome.section} label={t("handoffAction")} t={t} />
      ) : outcome.kind === "organizationChanged" ? (
        <ReloadButton t={t} also={retry} />
      ) : retry !== undefined ? (
        <button
          type="button"
          className="sigilen-org-button"
          onClick={() => {
            setFailure(null);
            retry();
          }}
        >
          {t("retry")}
        </button>
      ) : null}
    </div>
  );
}

interface ActionButtonProps {
  readonly busy: boolean;
  readonly onClick?: () => void;
  readonly label?: string;
  readonly submit?: boolean;
  readonly children: ReactNode;
}

/** Stays focusable while it is busy, so that the focus is not lost. A busy submit button submits nothing. */
export function ActionButton({ busy, onClick, label, submit = false, children }: ActionButtonProps) {
  return (
    <button
      type={submit ? "submit" : "button"}
      className="sigilen-org-button"
      aria-disabled={busy || undefined}
      aria-label={label}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onClick?.();
      }}
    >
      {children}
    </button>
  );
}

/** Asks before it acts. Cancel has the focus while it asks, and Escape goes back. */
export function ConfirmButton({ busy, label, question, t, onConfirm, children }: Omit<ActionButtonProps, "submit" | "onClick"> & { readonly question: string; readonly t: Translate; onConfirm(): void }) {
  const [asking, setAsking] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  useEffect(() => {
    if (asking) cancel.current?.focus();
    else if (wasAsking.current) trigger.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  if (!asking) {
    return (
      <button
        ref={trigger}
        type="button"
        className="sigilen-org-button"
        aria-label={label}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) setAsking(true);
        }}
      >
        {children}
      </button>
    );
  }
  return (
    <span
      role="group"
      aria-labelledby={id}
      className="sigilen-org-confirm"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        setAsking(false);
      }}
    >
      <span id={id}>{question}</span>{" "}
      <button
        type="button"
        className="sigilen-org-button"
        data-danger=""
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {children}
      </button>{" "}
      <button ref={cancel} type="button" className="sigilen-org-button" aria-describedby={id} onClick={() => setAsking(false)}>
        {t("cancel")}
      </button>
    </span>
  );
}

/** Goes on in the hosted portal. The address works once and is never shown. */
export function HandoffButton({ section, label, t }: { readonly section: OrganizationPortalSection; readonly label: ReactNode; readonly t: Translate }) {
  const { returnUrl, navigate, signIn } = useAdminContext();
  const api = useOrganizationApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const outcome = error === null ? null : outcomeOf(error, section);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <span className="sigilen-org-handoff">
      <ActionButton
        busy={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          api
            .createHandoff({ section, returnUrl })
            .then(({ url }) => {
              if (mounted.current) navigate(url);
            })
            .catch(setError)
            .finally(() => setBusy(false));
        }}
      >
        {label}
      </ActionButton>
      <span role="alert">{outcome !== null ? <OutcomeText outcome={outcome} t={t} /> : null}</span>
      {outcome?.kind === "signIn" ? (
        <SignInButton
          challenge={outcome.challenge}
          confirm={(challenge) => {
            signIn(challenge).then((done) => {
              if (done) setError(null);
            }, setError);
          }}
          t={t}
        />
      ) : null}
      {outcome?.kind === "organizationChanged" ? <ReloadButton t={t} /> : null}
    </span>
  );
}

export function MoreButton({ pages, t }: { readonly pages: { readonly hasMore: boolean; readonly loading: boolean; more(): void }; readonly t: Translate }) {
  return pages.hasMore ? (
    <ActionButton busy={pages.loading} onClick={pages.more}>
      {t("more")}
    </ActionButton>
  ) : null;
}

/** A moment in Unix seconds, or as ISO 8601. */
export type Moment = number | string;

function dateOf(at: Moment): Date | null {
  const date = new Date(typeof at === "number" ? at * 1000 : at);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function useDay(): (at: Moment) => string {
  const { locale } = useAdminContext();
  return (at) => {
    const date = dateOf(at);
    return date === null ? String(at) : new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
  };
}

export function When({ at }: { readonly at: Moment }) {
  const { locale } = useAdminContext();
  const date = dateOf(at);
  if (date === null) return at;
  return <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)}</time>;
}

interface InputProps {
  readonly label: string;
  readonly name: string;
  readonly type?: "text" | "email" | "url" | "search" | "date" | "password";
  readonly hint?: string;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly pattern?: string;
  readonly defaultValue?: string;
  readonly autoFocus?: boolean;
}

export function Input({ label, name, type = "text", hint, ...rest }: InputProps) {
  const id = useId();
  return (
    <div className="sigilen-org-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={type === "password" ? "new-password" : "off"}
        aria-describedby={hint !== undefined ? `${id}-hint` : undefined}
        {...rest}
      />
      {hint !== undefined ? <p id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}

export function Select({ label, name, options }: { readonly label: string; readonly name: string; readonly options: readonly { readonly value: string; readonly label: string }[] }) {
  const id = useId();
  return (
    <div className="sigilen-org-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

interface FormProps {
  readonly className: string;
  /** The text of the field `name`, without spaces around it. */
  readonly onSubmit: (value: (name: string) => string, form: HTMLFormElement) => void;
  readonly children: ReactNode;
}

export function Form({ className, onSubmit, children }: FormProps) {
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        onSubmit((name) => {
          const value = data.get(name);
          return typeof value === "string" ? value.trim() : "";
        }, form);
      }}
    >
      {children}
    </form>
  );
}

function classes(...names: readonly (string | undefined)[]): string {
  return names.filter((name) => name !== undefined && name !== "").join(" ");
}
