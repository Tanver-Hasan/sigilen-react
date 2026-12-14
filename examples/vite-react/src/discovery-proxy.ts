export const DISCOVERY_PREFIX = "/__verifyx-discovery";

const WELL_KNOWN = ["/.well-known/openid-configuration", "/.well-known/oauth-authorization-server", "/.well-known/jwks.json"];

function basePath(url: URL): string {
  return url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
}

/** The exact issuer-relative paths the dev proxy may serve. */
export function allowedDiscoveryPaths(issuer: string): string[] {
  const base = new URL(issuer);
  const prefix = basePath(base);
  return WELL_KNOWN.map((path) => prefix + path);
}

/**
 * Maps a request URL to the local dev-proxy path when it is one of the
 * issuer's discovery or JWKS endpoints. Everything else returns null so it
 * stays a direct CORS call (token, userinfo, revoke, APIs).
 */
export function proxiedDiscoveryUrl(requestUrl: string, issuer: string): string | null {
  let request: URL;
  let base: URL;
  try {
    request = new URL(requestUrl);
    base = new URL(issuer);
  } catch {
    return null;
  }
  if (request.origin !== base.origin) return null;
  const prefix = basePath(base);
  for (const path of WELL_KNOWN) {
    if (request.pathname === prefix + path) return DISCOVERY_PREFIX + request.pathname + request.search;
  }
  return null;
}
