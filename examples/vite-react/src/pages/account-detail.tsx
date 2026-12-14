import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useBankApi } from "../api/use-bank-api.js";
import { useApiQuery } from "../api/use-api-query.js";
import { accountsPayload, transactionsPayload, type Transaction } from "../api/types.js";
import { useBankRefreshKey } from "../layout.js";
import { usd, formatDate } from "../format.js";
import { EmptyState, ErrorPanel, Spinner } from "../ui.js";

const CATEGORIES = ["all", "income", "dining", "transport", "groceries", "shopping", "bills", "transfer", "other"];

export function AccountsIndex() {
  const api = useBankApi();
  const refreshKey = useBankRefreshKey();
  const accounts = useApiQuery(`accounts:${refreshKey}`, (signal) => api.call("/v1/accounts", accountsPayload, { signal }));
  if (accounts.status === "error") return <ErrorPanel message={accounts.error.message} onRetry={accounts.reload} />;
  if (accounts.status !== "ready") return <Spinner label="Loading accounts" />;
  if (accounts.data.accounts.length === 0) return <EmptyState title="No accounts" />;
  return (
    <div className="page">
      <h1>Accounts</h1>
      <div className="grid accounts">
        {accounts.data.accounts.map((account) => (
          <Link className="panel account-card" to={`/app/accounts/${account.id}`} key={account.id}>
            <span className="muted">
              {account.name} ·· {account.mask}
            </span>
            <strong className="balance">{usd(account.balanceCents)}</strong>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function AccountDetail() {
  const { id = "" } = useParams();
  const api = useBankApi();
  const refreshKey = useBankRefreshKey();
  const [cursor, setCursor] = useState<string | null>(null);
  const [extra, setExtra] = useState<readonly Transaction[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const accounts = useApiQuery(`accounts:${refreshKey}`, (signal) => api.call("/v1/accounts", accountsPayload, { signal }));
  const firstPage = useApiQuery(`tx:${refreshKey}:${id}`, (signal) => api.call(`/v1/accounts/${id}/transactions?limit=20`, transactionsPayload, { signal }));

  const account = accounts.status === "ready" ? accounts.data.accounts.find((a) => a.id === id) : undefined;
  const all = useMemo(() => [...(firstPage.status === "ready" ? firstPage.data.transactions : []), ...extra], [firstPage, extra]);
  const filtered = all.filter(
    (tx) =>
      (category === "all" || tx.category === category) &&
      (search === "" || tx.description.toLowerCase().includes(search.toLowerCase())),
  );
  const nextCursor = extra.length === 0 ? (firstPage.status === "ready" ? firstPage.data.nextCursor : null) : null;

  const loadMore = () => {
    if (nextCursor === null) return;
    setLoadingMore(true);
    void api
      .call(`/v1/accounts/${id}/transactions?limit=20&cursor=${encodeURIComponent(nextCursor)}`, transactionsPayload)
      .then(
        (page) => {
          setExtra((current) => [...current, ...page.transactions]);
          setCursor(page.nextCursor);
          setLoadingMore(false);
        },
        () => setLoadingMore(false),
      );
  };
  const moreCursor = extra.length > 0 ? cursor : nextCursor;

  if (accounts.status === "error") return <ErrorPanel message={accounts.error.message} onRetry={accounts.reload} />;
  if (firstPage.status === "error") return <ErrorPanel message={firstPage.error.message} onRetry={firstPage.reload} />;
  if (accounts.status === "ready" && account === undefined) {
    return <EmptyState title="Account not found" hint="It may belong to someone else, or it was closed." />;
  }

  return (
    <div className="page">
      <Link className="muted" to="/app">
        ← Back to overview
      </Link>
      {account === undefined ? (
        <Spinner label="Loading account" />
      ) : (
        <header className="account-head">
          <h1>
            {account.name} <span className="muted">·· {account.mask}</span>
          </h1>
          <strong className="balance">{usd(account.balanceCents)}</strong>
          <span className="muted">Available {usd(account.availableCents)}</span>
        </header>
      )}
      <div className="filters">
        <label className="sr-only" htmlFor="tx-search">
          Search transactions
        </label>
        <input
          id="tx-search"
          type="search"
          placeholder="Search transactions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <label className="sr-only" htmlFor="tx-category">
          Category
        </label>
        <select id="tx-category" value={category} onChange={(event) => setCategory(event.target.value)}>
          {CATEGORIES.map((entry) => (
            <option key={entry} value={entry}>
              {entry === "all" ? "All categories" : entry}
            </option>
          ))}
        </select>
      </div>
      {firstPage.status !== "ready" ? (
        <Spinner label="Loading transactions" />
      ) : filtered.length === 0 ? (
        <EmptyState title="No transactions match" hint="Try a different search or category." />
      ) : (
        <ul className="tx-list">
          {filtered.map((tx) => (
            <li className="tx-row" key={tx.id}>
              <span>
                <strong>{tx.description}</strong>
                <span className="muted">
                  {" "}
                  · {formatDate(tx.postedAt)} · {tx.category}
                </span>
              </span>
              <span className={tx.amountCents >= 0 ? "amount credit" : "amount"}>{usd(tx.amountCents)}</span>
            </li>
          ))}
        </ul>
      )}
      {moreCursor !== null ? (
        <button disabled={loadingMore} onClick={loadMore}>
          {loadingMore ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}
