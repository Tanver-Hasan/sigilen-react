import type { ReactNode } from "react";
import type { AuthClient } from "@verifyx/auth";
import { VerifyXContext } from "./context.js";

export interface VerifyXProviderProps {
  readonly client: AuthClient;
  readonly children?: ReactNode;
}

export function VerifyXProvider({ client, children }: VerifyXProviderProps) {
  return <VerifyXContext.Provider value={client}>{children}</VerifyXContext.Provider>;
}
