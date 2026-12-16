import { Link } from "react-router";
import { useAuth } from "@sigilen/react";
import { useBankApi } from "../api/use-bank-api.js";
import { useApiQuery } from "../api/use-api-query.js";
import { accountsPayload, payeesPayload, transactionsPayload, type BankAccount, type Transaction } from "../api/types.js";
import { useBankRefreshKey } from "../layout.js";
import { usd, formatDate } from "../format.js";
import { EmptyState, ErrorPanel, Spinner } from "../ui.js";

function SkeletonCards() {
  return (
    <div className="grid accounts" role="status" aria-label="Loading accounts">
      {[0, 1, 2].map((key) => (
        <div className="panel skeleton" key={key}>
          <span className="sr-only">Loading account…</span>
        </div>
      ))}
    </div>
  );
}

function AccountCard({ account }: { readonly account: BankAccount }) {
  return (
    <Link className="panel account-card" to={`/app/accounts/${account.id}`}>
      <span className="muted">
        {account.name} ·· {account.mask}
      </span>
      <strong className="balance">{usd(account.balanceCents)}</strong>
      <span className="muted">Available {usd(account.availableCents)}</span>
    </Link>
  );
}

function RecentActivity() {
  const api = useBankApi();
  const refreshKey = useBankRefreshKey();
  const accounts = useApiQuery(`accounts:${refreshKey}`, (signal) => api.call("/v1/accounts", accountsPayload, { signal }));
  const recent = useApiQuery(
    `recent:${refreshKey}:${accounts.status === "ready" ? accounts.data.accounts.map((a) => a.id).join(",") : ""}`,
    async (signal): Promise<readonly Transaction[]> => {
      if (accounts.status !== "ready") return [];
      const pages = await Promise.all(
        accounts.data.accounts.map((a) => api.call(`/v1/accounts/${a.id}/transactions?limit=5`, transactionsPayload, { signal })),
      );
      return pages
        .flatMap((page) => page.transactions)
        .sort((a, b) => b.postedAt.localeCompare(a.postedAt))
        .slice(0, 8);
    },
  );
  if (accounts.status === "error") return <ErrorPanel message={accounts.error.message} onRetry={accounts.reload} />;
  if (recent.status === "error") return <ErrorPanel message={recent.error.message} onRetry={recent.reload} />;
  if (recent.status !== "ready") return <Spinner label="Loading activity" />;
  if (recent.data.length === 0) return <EmptyState title="No activity yet" />;
  return (
    <ul className="tx-list">
      {recent.data.map((tx, index) => (
        <li className="tx-row" key={`${tx.id}-${index}`}>
          <span>
            <strong>{tx.description}</strong>
            <span className="muted"> · {formatDate(tx.postedAt)}</span>
          </span>
          <span className={tx.amountCents >= 0 ? "amount credit" : "amount"}>{usd(tx.amountCents)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Overview() {
  const { user } = useAuth();
  const api = useBankApi();
  const refreshKey = useBankRefreshKey();
  const accounts = useApiQuery(`accounts:${refreshKey}`, (signal) => api.call("/v1/accounts", accountsPayload, { signal }));
  const payees = useApiQuery(`payees:${refreshKey}`, (signal) => api.call("/v1/payees", payeesPayload, { signal }));
  const total = accounts.status === "ready" ? accounts.data.accounts.filter((a) => a.type !== "credit").reduce((sum, a) => sum + a.balanceCents, 0) : null;
  const firstPayee = payees.status === "ready" ? payees.data.payees.at(0) : undefined;
  return (
    <div className="page">
      <h1>
        Good to see you{user?.name !== undefined ? `, ${user.name.split(" ")[0]}` : ""}
      </h1>
      {total !== null ? <p className="total">Total balance {usd(total)}</p> : null}
      {accounts.status === "error" ? <ErrorPanel message={accounts.error.message} onRetry={accounts.reload} /> : null}
      {accounts.status === "loading" ? <SkeletonCards /> : null}
      {accounts.status === "ready" ? (
        accounts.data.accounts.length === 0 ? (
          <EmptyState title="No accounts" />
        ) : (
          <div className="grid accounts">
            {accounts.data.accounts.map((account) => (
              <AccountCard account={account} key={account.id} />
            ))}
          </div>
        )
      ) : null}
      <div className="quick-actions">
        <Link className="button primary" to="/app/transfer">
          Transfer money
        </Link>
        {firstPayee !== undefined ? (
          <Link className="button" to={`/app/transfer?payee=${firstPayee.id}`}>
            Pay {firstPayee.name}
          </Link>
        ) : null}
      </div>
      <h2>Recent activity</h2>
      <RecentActivity />
    </div>
  );
}
