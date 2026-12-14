export interface Account {
  readonly id: string;
  readonly type: "checking" | "savings" | "credit";
  readonly name: string;
  readonly mask: string;
  readonly currency: "USD";
  balanceCents: number;
  availableCents: number;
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

export interface Transfer {
  readonly id: string;
  readonly status: "completed";
  readonly fromAccountId: string;
  readonly to: { readonly type: "account"; readonly accountId: string } | { readonly type: "payee"; readonly payeeId: string };
  readonly amountCents: number;
  readonly memo: string | undefined;
  readonly createdAt: string;
}

export interface BankState {
  readonly accounts: Account[];
  readonly transactions: Map<string, Transaction[]>;
  readonly payees: Payee[];
  readonly transfersByKey: Map<string, Transfer>;
  transferSeq: number;
  txSeq: number;
}

const CATEGORIES = ["groceries", "dining", "transport", "utilities", "shopping", "income", "transfer"];
const DESCRIPTIONS: Record<string, readonly string[]> = {
  groceries: ["Harbor Market", "Fresh & Co"],
  dining: ["Cafe Meridian", "Noodle House"],
  transport: ["Metro Transit", "City Bike Share"],
  utilities: ["Northwind Power", "Clearwater Utilities"],
  shopping: ["Dockside Books", "Anchor Hardware"],
  income: ["Payroll — Acme Corp"],
  transfer: ["Transfer to savings"],
};

function seedFrom(sub: string): number {
  let hash = 2166136261;
  for (let i = 0; i < sub.length; i += 1) {
    hash ^= sub.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rng(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedBank(sub: string, now: () => number): BankState {
  const random = rng(seedFrom(sub));
  const pick = <T,>(list: readonly T[]): T => {
    const value = list[Math.floor(random() * list.length)];
    if (value === undefined) throw new Error("pick from an empty list");
    return value;
  };
  const mask = () => String(Math.floor(1000 + random() * 9000));
  const dayMs = 86_400_000;
  const end = now();

  const accounts: Account[] = [
    { id: "acc_checking", type: "checking", name: "Everyday Checking", mask: mask(), currency: "USD", balanceCents: 0, availableCents: 0 },
    { id: "acc_savings", type: "savings", name: "Harbor Savings", mask: mask(), currency: "USD", balanceCents: 0, availableCents: 0 },
    { id: "acc_credit", type: "credit", name: "Harbor Rewards Card", mask: mask(), currency: "USD", balanceCents: 0, availableCents: 0 },
  ];
  const checking = accounts[0];
  const savings = accounts[1];
  const credit = accounts[2];
  if (checking === undefined || savings === undefined || credit === undefined) throw new Error("seed invariant");

  const transactions = new Map<string, Transaction[]>();
  const tx: Transaction[] = [];
  let balance = 2_500_00 + Math.floor(random() * 500_00);
  for (let i = 0; i < 40; i += 1) {
    const postedAt = new Date(end - Math.floor(random() * 60) * dayMs).toISOString();
    const category = pick(CATEGORIES);
    const description = pick(DESCRIPTIONS[category] ?? ["Purchase"]);
    const amount = category === "income" ? 200_000 + Math.floor(random() * 100_000) : -(200 + Math.floor(random() * 15_000));
    balance += amount;
    tx.push({ id: `tx_seed_${i}`, accountId: checking.id, postedAt, description, category, amountCents: amount, balanceAfterCents: balance });
  }
  tx.sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1));
  transactions.set(checking.id, tx);
  checking.balanceCents = balance;
  checking.availableCents = balance;

  savings.balanceCents = 8_000_00 + Math.floor(random() * 4_000_00);
  savings.availableCents = savings.balanceCents;
  transactions.set(savings.id, [
    { id: "tx_seed_s0", accountId: savings.id, postedAt: new Date(end - 30 * dayMs).toISOString(), description: "Interest", category: "income", amountCents: 4_250, balanceAfterCents: savings.balanceCents },
  ]);

  credit.balanceCents = -(50_000 + Math.floor(random() * 150_000));
  credit.availableCents = 0;
  transactions.set(credit.id, []);

  const payees: Payee[] = [
    { id: "pay_power", name: "Northwind Power", bank: "Utility", mask: mask() },
    { id: "pay_rent", name: "Bayview Property Group", bank: "Harbor Bank", mask: mask() },
    { id: "pay_phone", name: "Signal Wireless", bank: "Telecom", mask: mask() },
  ];

  return { accounts, transactions, payees, transfersByKey: new Map(), transferSeq: 0, txSeq: 0 };
}
