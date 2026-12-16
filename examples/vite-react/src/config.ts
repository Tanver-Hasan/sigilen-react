export interface SampleConfig {
  readonly issuer: string;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly resource: string;
  readonly apiUrl: string;
  readonly readScope: string;
  readonly transferScope: string;
  readonly scope: string;
}

export type SampleConfigResult = { readonly ok: true; readonly config: SampleConfig } | { readonly ok: false; readonly missing: string[] };

const pick = (value: string | undefined, fallback: string): string => (value === "" || value === undefined ? fallback : value);

export function readConfig(): SampleConfigResult {
  const env = import.meta.env;
  const missing: string[] = [];
  const issuer = env.VITE_SIGILEN_ISSUER ?? "";
  const clientId = env.VITE_SIGILEN_CLIENT_ID ?? "";
  if (issuer === "") missing.push("VITE_SIGILEN_ISSUER");
  if (clientId === "") missing.push("VITE_SIGILEN_CLIENT_ID");
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    config: {
      issuer,
      clientId,
      redirectUri: pick(env.VITE_SIGILEN_REDIRECT_URI, `${window.location.origin}/`),
      resource: pick(env.VITE_SIGILEN_RESOURCE, "https://api.harbor-bank.example"),
      apiUrl: pick(env.VITE_BANK_API_URL, "http://localhost:4000"),
      readScope: pick(env.VITE_BANK_READ_SCOPE, "accounts:read"),
      transferScope: pick(env.VITE_BANK_TRANSFER_SCOPE, "transfers:write"),
      scope: pick(
        env.VITE_SIGILEN_SCOPE,
        `openid profile email offline_access ${pick(env.VITE_BANK_READ_SCOPE, "accounts:read")} ${pick(env.VITE_BANK_TRANSFER_SCOPE, "transfers:write")}`,
      ),
    },
  };
}
