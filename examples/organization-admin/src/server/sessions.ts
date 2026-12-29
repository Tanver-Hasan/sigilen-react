import {
  memoryTokenCache,
  memoryTransactionStorage,
  type ServerAuthClient,
  type TokenCache,
  type TransactionStorage,
} from "@sigilen/auth/server";

/** A sign-in, and after it the person's session with Sigilen, for one organization. */
export interface SignIn {
  readonly client: ServerAuthClient;
  /** As the sign-in named it. */
  readonly organization: string;
}

export interface AppSession {
  /** Null until the first sign-in is finished. */
  readonly current: SignIn | null;
  /** The sign-in that started last. `current` stays as it is until this one is finished. */
  pending: SignIn | null;
  /** Unix milliseconds. A session that never finished its sign-in ends early. */
  readonly expiresAt: number;
}

export interface ClientStores {
  readonly tokenCache: TokenCache;
  readonly transactionStorage: TransactionStorage;
  readonly sessionKey: string;
}

const SIGN_IN_MS = 10 * 60_000;
const SESSION_MS = 8 * 60 * 60_000;
const SWEEP_MS = 60_000;
const MAX_SESSIONS = 10_000;

/** Sessions in the memory of this one process. A real application keeps them in its session store, encrypted. */
export class Sessions {
  readonly #all = new Map<string, AppSession>();

  constructor(
    private readonly createClient: (stores: ClientStores) => ServerAuthClient,
    private readonly now: () => number,
  ) {
    // Also when nobody comes back: the refresh token of a session that is over must not stay valid.
    setInterval(() => this.sweep(), SWEEP_MS).unref();
  }

  find(id: string | null): AppSession | null {
    const session = id === null ? undefined : this.#all.get(id);
    if (id === null || session === undefined) return null;
    if (session.expiresAt > this.now()) return session;
    this.end(id);
    return null;
  }

  /** For a browser without a session. Null when there are too many of them. */
  start(): { readonly id: string; readonly session: AppSession } | null {
    this.sweep();
    if (this.#all.size >= MAX_SESSIONS) return null;
    return this.#add({ current: null, pending: null, expiresAt: this.now() + SIGN_IN_MS });
  }

  /** Every sign-in has a client of its own: an unfinished one changes nothing for the person who is signed in. */
  startSignIn(session: AppSession, organization: string): ServerAuthClient {
    session.pending?.client.destroy();
    const client = this.createClient({ tokenCache: memoryTokenCache(), transactionStorage: memoryTransactionStorage(), sessionKey: randomId() });
    session.pending = { client, organization };
    return client;
  }

  /** After a sign-in: a new id, so that one somebody else may know is worth nothing. The tokens of the old session are revoked. */
  finishSignIn(id: string, signIn: SignIn): string {
    const session = this.#all.get(id);
    if (session?.pending === signIn) session.pending = null;
    this.end(id);
    return this.#add({ current: signIn, pending: null, expiresAt: this.now() + SESSION_MS }).id;
  }

  /** Forgets the session and revokes its refresh token. */
  end(id: string): void {
    const session = this.#all.get(id);
    this.#all.delete(id);
    session?.pending?.client.destroy();
    const client = session?.current?.client;
    // The session is over here also when Sigilen cannot be reached.
    client?.logout().catch(() => null).finally(() => client.destroy());
  }

  sweep(): void {
    for (const [id, { expiresAt }] of this.#all) if (expiresAt <= this.now()) this.end(id);
  }

  #add(session: AppSession): { readonly id: string; readonly session: AppSession } {
    const id = randomId();
    this.#all.set(id, session);
    return { id, session };
  }
}

function randomId(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}
