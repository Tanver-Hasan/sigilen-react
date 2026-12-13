import { useSyncExternalStore } from "react";
import { useClient } from "./context.js";

export function useHasScope(scope: string, request?: { readonly resource?: string }): boolean {
  const client = useClient("useHasScope");
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot);
  if (snapshot.status !== "authenticated") return false;
  return client.hasScope(scope, request?.resource !== undefined ? { resource: request.resource } : undefined);
}
