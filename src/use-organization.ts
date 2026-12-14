import { useEffect, useState, useSyncExternalStore } from "react";
import type { AuthError, OrganizationClaims, SessionSnapshot, User } from "@verifyx/auth";
import { useClient } from "./context.js";
import { toAuthError } from "./redirect.js";

export interface UseOrganizationResult {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly organization: OrganizationClaims | null;
  readonly error: AuthError | null;
}

interface StoredOrganization {
  readonly user: User | SessionSnapshot;
  readonly status: "ready" | "error";
  readonly organization: OrganizationClaims | null;
  readonly error: AuthError | null;
}

export function useOrganization(): UseOrganizationResult {
  const client = useClient("useOrganization");
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot);
  // A session without an ID token is authenticated with no user; the snapshot
  // object is then the identity a re-read keys on.
  const user = snapshot.status === "authenticated" ? (snapshot.user ?? snapshot) : null;
  const [stored, setStored] = useState<StoredOrganization | null>(null);

  useEffect(() => {
    if (user === null) return;
    let active = true;
    client.getTokens().then(
      (tokens) => {
        // Only the organization claims may leave this call; the TokenSet itself never reaches state.
        if (active) setStored({ user, status: "ready", organization: tokens.organization ?? null, error: null });
      },
      (error: unknown) => {
        if (active) setStored({ user, status: "error", organization: null, error: toAuthError(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [client, user]);

  if (user === null) return { status: "idle", organization: null, error: null };
  if (stored === null || stored.user !== user) return { status: "loading", organization: null, error: null };
  return { status: stored.status, organization: stored.organization, error: stored.error };
}
