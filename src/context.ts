import { createContext, useContext } from "react";
import type { AuthClient, AuthError } from "@verifyx/auth";

export interface VerifyXContextValue {
  readonly client: AuthClient;
  readonly redirectError: AuthError | null;
  readonly redirecting: boolean;
}

export const VerifyXContext = createContext<VerifyXContextValue | null>(null);

export function useClient(hook: string): AuthClient {
  const value = useContext(VerifyXContext);
  if (value === null) {
    throw new Error(`${hook} must be used inside <VerifyXProvider>.`);
  }
  return value.client;
}

export function useRedirectError(): AuthError | null {
  const value = useContext(VerifyXContext);
  if (value === null) {
    throw new Error("useRedirectError must be used inside <VerifyXProvider>.");
  }
  return value.redirectError;
}

export function useRedirecting(): boolean {
  const value = useContext(VerifyXContext);
  if (value === null) {
    throw new Error("useRedirecting must be used inside <VerifyXProvider>.");
  }
  return value.redirecting;
}
