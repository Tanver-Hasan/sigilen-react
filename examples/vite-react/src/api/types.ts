export interface BankAccount {
  readonly id: string;
  readonly type: "checking" | "savings" | "credit";
  readonly name: string;
  readonly mask: string;
  readonly currency: string;
  readonly balanceCents: number;
  readonly availableCents: number;
}

export interface Transaction {
  readonly id: string;
  readonly accountId: string;
  readonly postedAt: string;
  readonly description: string;
  readonly category: string;
  readonly amountCents: number;
  readonly balanceAfterCents: number;
}

export interface Payee {
  readonly id: string;
  readonly name: string;
  readonly bank: string;
  readonly mask: string;
}

export interface Me {
  readonly sub: string;
  readonly scope: readonly string[];
  readonly acr: string | null;
  readonly authTime: number | null;
  readonly bound: boolean;
}

export type TransferTarget = { readonly type: "account"; readonly accountId: string } | { readonly type: "payee"; readonly payeeId: string };

export interface Transfer {
  readonly id: string;
  readonly status: string;
  readonly fromAccountId: string;
  readonly to: TransferTarget;
  readonly amountCents: number;
  readonly memo: string | undefined;
  readonly createdAt: string;
}

import { isRecord } from "./guards.js";

const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

function account(value: unknown): BankAccount | null {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const name = str(value.name);
  const mask = str(value.mask);
  const currency = str(value.currency);
  const balanceCents = num(value.balanceCents);
  const availableCents = num(value.availableCents);
  const type = value.type;
  if (id === null || name === null || mask === null || currency === null || balanceCents === null || availableCents === null) return null;
  if (type !== "checking" && type !== "savings" && type !== "credit") return null;
  return { id, type, name, mask, currency, balanceCents, availableCents };
}

export function accountsPayload(value: unknown): { accounts: readonly BankAccount[] } | null {
  if (!isRecord(value) || !Array.isArray(value.accounts)) return null;
  const accounts: BankAccount[] = [];
  for (const item of value.accounts) {
    const entry = account(item);
    if (entry === null) return null;
    accounts.push(entry);
  }
  return { accounts };
}

function transaction(value: unknown): Transaction | null {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const accountId = str(value.accountId);
  const postedAt = str(value.postedAt);
  const description = str(value.description);
  const category = str(value.category);
  const amountCents = num(value.amountCents);
  const balanceAfterCents = num(value.balanceAfterCents);
  if (id === null || accountId === null || postedAt === null || description === null || category === null || amountCents === null || balanceAfterCents === null) {
    return null;
  }
  return { id, accountId, postedAt, description, category, amountCents, balanceAfterCents };
}

export function transactionsPayload(value: unknown): { transactions: readonly Transaction[]; nextCursor: string | null } | null {
  if (!isRecord(value) || !Array.isArray(value.transactions)) return null;
  const nextCursor = value.nextCursor;
  if (nextCursor !== null && typeof nextCursor !== "string") return null;
  const transactions: Transaction[] = [];
  for (const item of value.transactions) {
    const entry = transaction(item);
    if (entry === null) return null;
    transactions.push(entry);
  }
  return { transactions, nextCursor: nextCursor ?? null };
}

function payee(value: unknown): Payee | null {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const name = str(value.name);
  const bank = str(value.bank);
  const mask = str(value.mask);
  if (id === null || name === null || bank === null || mask === null) return null;
  return { id, name, bank, mask };
}

export function payeesPayload(value: unknown): { payees: readonly Payee[] } | null {
  if (!isRecord(value) || !Array.isArray(value.payees)) return null;
  const payees: Payee[] = [];
  for (const item of value.payees) {
    const entry = payee(item);
    if (entry === null) return null;
    payees.push(entry);
  }
  return { payees };
}

export function mePayload(value: unknown): Me | null {
  if (!isRecord(value) || !Array.isArray(value.scope)) return null;
  const sub = str(value.sub);
  const acr = value.acr;
  const authTime = value.authTime;
  if (sub === null || typeof value.bound !== "boolean") return null;
  if (acr !== null && typeof acr !== "string") return null;
  if (authTime !== null && typeof authTime !== "number") return null;
  const scope: string[] = [];
  for (const entry of value.scope) {
    if (typeof entry !== "string") return null;
    scope.push(entry);
  }
  return { sub, scope, acr: acr ?? null, authTime: authTime ?? null, bound: value.bound };
}

function transferTarget(value: unknown): TransferTarget | null {
  if (!isRecord(value)) return null;
  if (value.type === "account") {
    const accountId = str(value.accountId);
    return accountId === null ? null : { type: "account", accountId };
  }
  if (value.type === "payee") {
    const payeeId = str(value.payeeId);
    return payeeId === null ? null : { type: "payee", payeeId };
  }
  return null;
}

export function transferPayload(value: unknown): { transfer: Transfer } | null {
  if (!isRecord(value) || !isRecord(value.transfer)) return null;
  const raw = value.transfer;
  const id = str(raw.id);
  const status = str(raw.status);
  const fromAccountId = str(raw.fromAccountId);
  const amountCents = num(raw.amountCents);
  const createdAt = str(raw.createdAt);
  const to = transferTarget(raw.to);
  const memo = raw.memo;
  if (id === null || status === null || fromAccountId === null || amountCents === null || createdAt === null || to === null) return null;
  if (memo !== undefined && typeof memo !== "string") return null;
  return { transfer: { id, status, fromAccountId, to, amountCents, memo, createdAt } };
}
