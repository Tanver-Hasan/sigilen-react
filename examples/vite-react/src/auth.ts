import { createAuthClient, type AuthClient } from "@verifyx/auth";
import { readConfig, type SampleConfig, type SampleConfigResult } from "./config.js";

export interface AuthSetup {
  readonly configResult: SampleConfigResult;
  readonly client: AuthClient | null;
  readonly error: Error | null;
}

function build(): AuthSetup {
  const configResult = readConfig();
  if (!configResult.ok) return { configResult, client: null, error: null };
  const config: SampleConfig = configResult.config;
  try {
    const client = createAuthClient({
      issuer: config.issuer,
      clientId: config.clientId,
      redirectUri: config.redirectUri,
      ...(config.resource !== undefined ? { resource: config.resource } : {}),
      scope: config.scope,
    });
    return { configResult, client, error: null };
  } catch (error: unknown) {
    return { configResult, client: null, error: error instanceof Error ? error : new Error(String(error)) };
  }
}

export const authSetup: AuthSetup = build();
