export interface SampleConfig {
  readonly issuer: string;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly resource: string | undefined;
  readonly apiUrl: string;
  readonly scope: string;
  readonly scopeCheck: string;
}

export type SampleConfigResult = { readonly ok: true; readonly config: SampleConfig } | { readonly ok: false; readonly missing: string[] };

export function readConfig(): SampleConfigResult {
  const env = import.meta.env;
  const missing: string[] = [];
  const issuer = env.VITE_VERIFYX_ISSUER ?? "";
  const clientId = env.VITE_VERIFYX_CLIENT_ID ?? "";
  if (issuer === "") missing.push("VITE_VERIFYX_ISSUER");
  if (clientId === "") missing.push("VITE_VERIFYX_CLIENT_ID");
  const resource = env.VITE_VERIFYX_RESOURCE === "" || env.VITE_VERIFYX_RESOURCE === undefined ? undefined : env.VITE_VERIFYX_RESOURCE;
  const apiUrl = env.VITE_VERIFYX_API_URL === "" || env.VITE_VERIFYX_API_URL === undefined ? undefined : env.VITE_VERIFYX_API_URL;
  // A grant handle only fetches its own resource origin; userinfo needs no resource.
  if (resource !== undefined && apiUrl === undefined) missing.push("VITE_VERIFYX_API_URL");
  if (missing.length > 0) return { ok: false, missing };
  const redirectUri = env.VITE_VERIFYX_REDIRECT_URI === "" || env.VITE_VERIFYX_REDIRECT_URI === undefined ? `${window.location.origin}/` : env.VITE_VERIFYX_REDIRECT_URI;
  return {
    ok: true,
    config: {
      issuer,
      clientId,
      redirectUri,
      resource,
      apiUrl: apiUrl ?? `${issuer}/userinfo`,
      scope: env.VITE_VERIFYX_SCOPE === "" || env.VITE_VERIFYX_SCOPE === undefined ? "openid profile email offline_access" : env.VITE_VERIFYX_SCOPE,
      scopeCheck: env.VITE_VERIFYX_SCOPE_CHECK === "" || env.VITE_VERIFYX_SCOPE_CHECK === undefined ? "profile" : env.VITE_VERIFYX_SCOPE_CHECK,
    },
  };
}
