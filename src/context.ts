import { createContext, useContext } from "react";
import type { AuthClient, AuthError } from "@sigilen/auth";

export interface SigilenContextValue {
  readonly client: AuthClient;
  readonly redirectError: AuthError | null;
  readonly redirecting: boolean;
}

export const SigilenContext = createContext<SigilenContextValue | null>(null);

export function useClient(hook: string): AuthClient {
  const value = useContext(SigilenContext);
  if (value === null) {
    throw new Error(`${hook} must be used inside <SigilenProvider>.`);
  }
  return value.client;
}

export function useRedirectError(): AuthError | null {
  const value = useContext(SigilenContext);
  if (value === null) {
    throw new Error("useRedirectError must be used inside <SigilenProvider>.");
  }
  return value.redirectError;
}

export function useRedirecting(): boolean {
  const value = useContext(SigilenContext);
  if (value === null) {
    throw new Error("useRedirecting must be used inside <SigilenProvider>.");
  }
  return value.redirecting;
}
