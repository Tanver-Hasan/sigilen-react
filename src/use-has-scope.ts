import { useSyncExternalStore } from "react";
import { useClient } from "./context.js";

export function useHasScope(scope: string, request?: { readonly resource?: string }): boolean {
  const client = useClient("useHasScope");
  useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot);
  return client.hasScope(scope, request?.resource !== undefined ? { resource: request.resource } : undefined);
}
