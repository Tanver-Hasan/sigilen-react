import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth, useHasScope } from "@verifyx/react";
import { useBankApi } from "../api/use-bank-api.js";
import { useApiQuery } from "../api/use-api-query.js";
import { ApiError, InsufficientScope, StepUpRequired } from "../api/errors.js";
import { accountsPayload, payeesPayload, transferPayload, type Transfer, type TransferTarget } from "../api/types.js";
import { readConfig } from "../config.js";
import { useBankRefresh } from "../layout.js";
import { usd, formatDateTime } from "../format.js";
import { EmptyState, ErrorPanel, Spinner, useToast } from "../ui.js";

const DRAFT_KEY = "harbor:transfer-draft";

interface Draft {
  readonly fromAccountId: string;
  readonly to: TransferTarget;
  readonly amountCents: number;
  readonly memo: string;
  readonly idempotencyKey: string;
}

function isDraft(value: unknown): value is Draft {
  if (typeof value !== "object" || value === null) return false;
  const raw = value as Record<string, unknown>;
  const to = raw.to;
  if (typeof raw.fromAccountId !== "string" || typeof raw.amountCents !== "number" || typeof raw.memo !== "string") return false;
  if (typeof raw.idempotencyKey !== "string") return false;
  if (typeof to !== "object" || to === null) return false;
  const target = to as Record<string, unknown>;
  if (target.type === "account") return typeof target.accountId === "string";
  if (target.type === "payee") return typeof target.payeeId === "string";
  return false;
}

function readDraft(): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function describeTo(to: TransferTarget, ownName: (id: string) => string | undefined, payeeName: (id: string) => string | undefined): string {
  if (to.type === "account") return ownName(to.accountId) ?? "another account";
  return payeeName(to.payeeId) ?? "a payee";
}

export function TransferPage() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const refresh = useBankRefresh();
  const { stepUp, pending } = useAuth();
  const configResult = readConfig();
  const resource = configResult.ok ? configResult.config.resource : "";
  const scope = configResult.ok ? configResult.config.scope : "";
  const canTransfer = useHasScope("transfers:write", { resource });
  const api = useBankApi();
  const accounts = useApiQuery("accounts", (signal) => api.call("/v1/accounts", accountsPayload, { signal }));
  const payees = useApiQuery("payees", (signal) => api.call("/v1/payees", payeesPayload, { signal }));

  const [step, setStep] = useState<"form" | "review" | "receipt">("form");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [challenge, setChallenge] = useState<{ acrValues: string; maxAge: number } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Transfer | null>(null);

  const [fromId, setFromId] = useState("");
  const [toValue, setToValue] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");

  // Preselect a payee from the overview quick action.
  useEffect(() => {
    const payee = params.get("payee");
    if (payee !== null && toValue === "") setToValue(`payee:${payee}`);
  }, [params, toValue]);

  // Back from step-up: restore the saved draft straight to review.
  useEffect(() => {
    if (params.get("resume") !== "1") return;
    const saved = readDraft();
    if (saved !== null) {
      setDraft(saved);
      setStep("review");
    }
    const next = new URLSearchParams(params);
    next.delete("resume");
    setParams(next, { replace: true });
  }, [params, setParams]);

  const ownName = useMemo(() => {
    const map = new Map<string, string>();
    if (accounts.status === "ready") accounts.data.accounts.forEach((a) => map.set(a.id, a.name));
    return (id: string) => map.get(id);
  }, [accounts]);
  const payeeName = useMemo(() => {
    const map = new Map<string, string>();
    if (payees.status === "ready") payees.data.payees.forEach((p) => map.set(p.id, p.name));
    return (id: string) => map.get(id);
  }, [payees]);

  const sourceAccounts = accounts.status === "ready" ? accounts.data.accounts.filter((a) => a.type !== "credit") : [];

  const parseAmount = (raw: string): number | null => {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
    if (match === null) return null;
    const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
    return cents >= 1 && cents <= 100_000_000 ? cents : null;
  };

  const targetFromSelect = (value: string): TransferTarget | null => {
    if (value.startsWith("payee:")) return { type: "payee", payeeId: value.slice(6) };
    if (value.startsWith("account:")) return { type: "account", accountId: value.slice(8) };
    return null;
  };

  const review = () => {
    setFormError(null);
    const to = targetFromSelect(toValue);
    const amountCents = parseAmount(amount);
    if (fromId === "") return setFormError("Choose an account to send from.");
    if (to === null) return setFormError("Choose where the money goes.");
    if (to.type === "account" && to.accountId === fromId) return setFormError("Pick a different destination account.");
    if (amountCents === null) return setFormError("Enter an amount between $0.01 and $1,000,000.");
    if (memo.length > 140) return setFormError("Keep the memo under 140 characters.");
    setDraft({ fromAccountId: fromId, to, amountCents, memo, idempotencyKey: crypto.randomUUID() });
    setStep("review");
  };

  const beginStepUp = (acrValues: string, maxAge: number) => {
    const current = draft;
    if (current !== null) {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(current));
    }
    void stepUp({
      acrValues,
      maxAge,
      scope,
      resource,
      appState: "/app/transfer?resume=1",
    });
  };

  const send = () => {
    const current = draft;
    if (current === null) return;
    setSubmitError(null);
    setBusy(true);
    void api
      .call("/v1/transfers", transferPayload, {
        method: "POST",
        idempotencyKey: current.idempotencyKey,
        body: { fromAccountId: current.fromAccountId, to: current.to, amountCents: current.amountCents, ...(current.memo !== "" ? { memo: current.memo } : {}) },
      })
      .then(
        (payload) => {
          setBusy(false);
          setReceipt(payload.transfer);
          setStep("receipt");
          window.sessionStorage.removeItem(DRAFT_KEY);
          toast.push(`Sent ${usd(payload.transfer.amountCents)}`);
          refresh();
        },
        (cause: unknown) => {
          setBusy(false);
          if (cause instanceof StepUpRequired) {
            setChallenge({ acrValues: cause.acrValues ?? "urn:verifyx:aal:2", maxAge: cause.maxAge ?? 300 });
            return;
          }
          setSubmitError(cause instanceof Error ? cause : new Error(String(cause)));
        },
      );
  };

  if (accounts.status === "error") return <ErrorPanel message={accounts.error.message} onRetry={accounts.reload} />;
  if (payees.status === "error") return <ErrorPanel message={payees.error.message} onRetry={payees.reload} />;
  if (accounts.status !== "ready" || payees.status !== "ready") return <Spinner label="Loading transfer form" />;

  if (!canTransfer || challenge !== null) {
    const wanted = challenge ?? { acrValues: "urn:verifyx:aal:2", maxAge: 300 };
    return (
      <div className="page narrow">
        <div className="panel">
          <h1>Confirm it&rsquo;s you</h1>
          <p>
            Sending money needs a recent second-factor check. Harbor Bank will ask VerifyX to verify you, then bring you
            right back to this transfer.
          </p>
          <button
            className="primary"
            disabled={pending === "stepUp"}
            onClick={() => beginStepUp(wanted.acrValues, wanted.maxAge)}
          >
            {pending === "stepUp" ? "Redirecting…" : "Verify me"}
          </button>
          <p className="muted">Your draft is saved on this device only.</p>
        </div>
      </div>
    );
  }

  if (step === "receipt" && receipt !== null) {
    return (
      <div className="page narrow">
        <div className="panel">
          <h1>Transfer sent</h1>
          <dl className="receipt">
            <dt>Amount</dt>
            <dd>{usd(receipt.amountCents)}</dd>
            <dt>To</dt>
            <dd>{describeTo(receipt.to, ownName, payeeName)}</dd>
            <dt>When</dt>
            <dd>{formatDateTime(receipt.createdAt)}</dd>
            <dt>Reference</dt>
            <dd>{receipt.id}</dd>
          </dl>
          <Link className="button primary" to="/app">
            Back to overview
          </Link>
        </div>
      </div>
    );
  }

  if (step === "review" && draft !== null) {
    return (
      <div className="page narrow">
        <h1>Review your transfer</h1>
        <div className="panel">
          <dl className="receipt">
            <dt>From</dt>
            <dd>{ownName(draft.fromAccountId) ?? draft.fromAccountId}</dd>
            <dt>To</dt>
            <dd>{describeTo(draft.to, ownName, payeeName)}</dd>
            <dt>Amount</dt>
            <dd>{usd(draft.amountCents)}</dd>
            {draft.memo !== "" ? (
              <>
                <dt>Memo</dt>
                <dd>{draft.memo}</dd>
              </>
            ) : null}
          </dl>
          {submitError instanceof InsufficientScope ? (
            <div className="panel error" role="alert">
              <p>
                This app is not allowed to move money
                {submitError.scope !== undefined ? ` (missing ${submitError.scope})` : ""}.
              </p>
            </div>
          ) : null}
          {submitError !== null && !(submitError instanceof InsufficientScope) ? (
            <div className="panel error" role="alert">
              <p>{submitError instanceof ApiError ? submitError.message : "The transfer could not be sent."}</p>
            </div>
          ) : null}
          <div className="actions">
            <button
              onClick={() => {
                setStep("form");
                setSubmitError(null);
              }}
            >
              Back
            </button>
            <button className="primary" disabled={busy} onClick={send}>
              {busy ? "Sending…" : `Send ${usd(draft.amountCents)}`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <h1>Transfer money</h1>
      {sourceAccounts.length === 0 ? (
        <EmptyState title="Nothing to send from" hint="Transfers need a checking or savings account." />
      ) : (
        <div className="panel">
          <div className="field">
            <label htmlFor="tx-from">From</label>
            <select id="tx-from" value={fromId} onChange={(event) => setFromId(event.target.value)}>
              <option value="">Choose an account</option>
              {sourceAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} ·· {account.mask} — {usd(account.availableCents)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tx-to">To</label>
            <select id="tx-to" value={toValue} onChange={(event) => setToValue(event.target.value)}>
              <option value="">Choose a destination</option>
              <optgroup label="Your accounts">
                {accounts.data.accounts.map((account) => (
                  <option key={account.id} value={`account:${account.id}`}>
                    {account.name} ·· {account.mask}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Payees">
                {payees.data.payees.map((payee) => (
                  <option key={payee.id} value={`payee:${payee.id}`}>
                    {payee.name} — {payee.bank} ·· {payee.mask}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="field">
            <label htmlFor="tx-amount">Amount (USD)</label>
            <input id="tx-amount" inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="tx-memo">Memo</label>
            <input id="tx-memo" maxLength={140} placeholder="Optional" value={memo} onChange={(event) => setMemo(event.target.value)} />
          </div>
          {formError !== null ? (
            <p className="field-error" role="alert">
              {formError}
            </p>
          ) : null}
          <button className="primary" onClick={review}>
            Review transfer
          </button>
        </div>
      )}
    </div>
  );
}
