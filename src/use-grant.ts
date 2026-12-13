import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { AuthError, Grant, GrantRequest } from "@verifyx/auth";
import { useClient } from "./context.js";
import { toAuthError } from "./redirect.js";

export interface UseGrantRequest {
  readonly resource?: string;
  readonly scope?: string;
  readonly allowedOrigins?: readonly string[];
}

export interface UseGrantResult {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly grant: Grant | null;
  readonly error: AuthError | null;
  retry(): void;
}

interface StoredGrant {
  readonly key: string;
  readonly sub: string;
  readonly retry: number;
  readonly status: "ready" | "error";
  readonly grant: Grant | null;
  readonly error: AuthError | null;
}

export function useGrant(request: UseGrantRequest = {}): UseGrantResult {
  const client = useClient("useGrant");
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot);
  const { resource, scope, allowedOrigins } = request;
  const key = JSON.stringify([resource ?? null, scope ?? null, allowedOrigins ?? null]);
  const sub = snapshot.status === "authenticated" ? snapshot.user?.sub ?? "" : null;
  const [retryCount, setRetryCount] = useState(0);
  const [stored, setStored] = useState<StoredGrant | null>(null);
  const retry = useCallback(() => setRetryCount((count) => count + 1), []);

  useEffect(() => {
    if (sub === null) return;
    let active = true;
    const req: GrantRequest = {
      ...(resource !== undefined ? { resource } : {}),
      ...(scope !== undefined ? { scope } : {}),
      ...(allowedOrigins !== undefined ? { allowedOrigins } : {}),
    };
    client.getGrant(req).then(
      (grant) => {
        if (active) setStored({ key, sub, retry: retryCount, status: "ready", grant, error: null });
      },
      (error: unknown) => {
        if (active) setStored({ key, sub, retry: retryCount, status: "error", grant: null, error: toAuthError(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [client, key, sub, retryCount]);

  if (sub === null) return { status: "idle", grant: null, error: null, retry };
  if (stored === null || stored.key !== key || stored.sub !== sub || stored.retry !== retryCount) {
    return { status: "loading", grant: null, error: null, retry };
  }
  return { status: stored.status, grant: stored.grant, error: stored.error, retry };
}
