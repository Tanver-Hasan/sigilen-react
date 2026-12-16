import { createAuthClient, type AuthClient } from "@sigilen/auth";
import { readConfig, type SampleConfig, type SampleConfigResult } from "./config.js";
import { proxiedDiscoveryUrl } from "./discovery-proxy.js";

export interface AuthSetup {
  readonly configResult: SampleConfigResult;
  readonly client: AuthClient | null;
  readonly error: Error | null;
}

function build(): AuthSetup {
  const configResult = readConfig();
  if (!configResult.ok) return { configResult, client: null, error: null };
  const config: SampleConfig = configResult.config;
  // Dev only (Sigilen#2384): route just the issuer's discovery/JWKS requests
  // through the Vite proxy. Token, userinfo, revoke and API calls stay direct.
  const devFetch: typeof fetch = (input, init) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const proxied = proxiedDiscoveryUrl(raw, config.issuer);
    if (proxied === null) return fetch(input, init);
    return fetch(proxied, input instanceof Request ? input : init);
  };
  try {
    const client = createAuthClient({
      issuer: config.issuer,
      clientId: config.clientId,
      redirectUri: config.redirectUri,
      ...(config.resource !== undefined ? { resource: config.resource } : {}),
      scope: config.scope,
      ...(import.meta.env.DEV ? { fetch: devFetch } : {}),
    });
    return { configResult, client, error: null };
  } catch (error: unknown) {
    return { configResult, client: null, error: error instanceof Error ? error : new Error(String(error)) };
  }
}

export const authSetup: AuthSetup = build();
