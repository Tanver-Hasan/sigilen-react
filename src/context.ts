import { createContext, useContext } from "react";
import type { AuthClient } from "@verifyx/auth";

export const VerifyXContext = createContext<AuthClient | null>(null);

export function useClient(hook: string): AuthClient {
  const client = useContext(VerifyXContext);
  if (client === null) {
    throw new Error(`${hook} must be used inside <VerifyXProvider>.`);
  }
  return client;
}
