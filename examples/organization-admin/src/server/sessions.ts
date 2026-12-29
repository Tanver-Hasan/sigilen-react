import { memoryTokenCache, memoryTransactionStorage, type ServerAuthClient, type TokenCache, type TransactionStorage } from "@sigilen/auth/server";

export interface AppSession {
  readonly client: ServerAuthClient;
  /** Unix milliseconds. A session that never finished its sign-in ends early. */
  expiresAt: number;
}

const SIGN_IN_MS = 10 * 60_000;
const SESSION_MS = 8 * 60 * 60_000;
const MAX_SESSIONS = 10_000;

/** Sessions in the memory of this one process. A real application keeps them in its session store, encrypted. */
export class Sessions {
  readonly #all = new Map<string, AppSession>();

  constructor(
    private readonly createClient: (stores: { tokenCache: TokenCache; transactionStorage: TransactionStorage }) => ServerAuthClient,
    private readonly now: () => number,
  ) {}

  find(id: string | null): AppSession | null {
    const session = id === null ? undefined : this.#all.get(id);
    if (id === null || session === undefined) return null;
    if (session.expiresAt > this.now()) return session;
    this.end(id);
    return null;
  }

  /** For a sign-in that starts. Null when there are too many of them. */
  start(): { readonly id: string; readonly session: AppSession } | null {
    for (const [id, { expiresAt }] of this.#all) if (expiresAt <= this.now()) this.end(id);
    if (this.#all.size >= MAX_SESSIONS) return null;
    const client = this.createClient({ tokenCache: memoryTokenCache(), transactionStorage: memoryTransactionStorage() });
    return this.#add({ client, expiresAt: this.now() + SIGN_IN_MS });
  }

  /** After a sign-in: a new id, so that one somebody else may know is worth nothing. */
  renew(id: string, session: AppSession): string {
    this.#all.delete(id);
    return this.#add({ client: session.client, expiresAt: this.now() + SESSION_MS }).id;
  }

  end(id: string): void {
    this.#all.get(id)?.client.destroy();
    this.#all.delete(id);
  }

  #add(session: AppSession): { readonly id: string; readonly session: AppSession } {
    const id = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
    this.#all.set(id, session);
    return { id, session };
  }
}
