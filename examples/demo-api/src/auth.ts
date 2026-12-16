import { createHash } from "node:crypto";
import { EmbeddedJWK, calculateJwkThumbprint, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from "jose";

const ALGORITHMS = ["ES256", "RS256", "PS256"];
const DPOP_PROOF_MAX_AGE_MS = 60_000;
const JTI_WINDOW_MS = 120_000;
export const AAL2_OR_HIGHER = new Set(["urn:sigilen:aal:2", "urn:sigilen:aal:2:phr", "urn:sigilen:aal:3"]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export interface AccessClaims {
  readonly sub: string;
  readonly scope: readonly string[];
  readonly acr: string | null;
  readonly authTime: number | null;
  readonly bound: boolean;
}

export interface AuthSuccess {
  readonly ok: true;
  readonly claims: AccessClaims;
  readonly scheme: "Bearer" | "DPoP";
}

export interface AuthFailure {
  readonly ok: false;
  readonly status: 401;
  readonly scheme: "Bearer" | "DPoP";
  readonly code: string;
  readonly challenge: string;
}

export type AuthResult = AuthSuccess | AuthFailure;

export interface AuthOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly jwks: JWTVerifyGetKey;
  readonly publicUrl: string;
  readonly method: string;
  readonly path: string;
  readonly headers: { readonly authorization?: string; readonly dpop?: string };
  readonly now?: () => number;
}

function fail(scheme: "Bearer" | "DPoP", challenge: string): AuthFailure {
  return { ok: false, status: 401, scheme, code: "invalid_token", challenge };
}

function base64urlSha256(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

interface DpopPayload extends JWTPayload {
  readonly htm?: string;
  readonly htu?: string;
  readonly ath?: string;
  readonly jkt?: string;
}

export async function authenticate(options: AuthOptions): Promise<AuthResult> {
  const now = (options.now ?? Date.now)();
  const header = options.headers.authorization ?? "";
  const match = /^(Bearer|DPoP) (\S+)$/.exec(header);
  if (match === null) {
    return { ok: false, status: 401, scheme: "Bearer", code: "invalid_token", challenge: 'Bearer realm="harbor-bank"' };
  }
  const scheme = match[1] === "DPoP" ? "DPoP" : "Bearer";
  const token = match[2] ?? "";

  let payload: JWTPayload;
  let headerTyp: string | undefined;
  try {
    const verified = await jwtVerify(token, options.jwks, {
      issuer: options.issuer,
      audience: options.audience,
      algorithms: ALGORITHMS,
      clockTolerance: 30,
    });
    payload = verified.payload;
    headerTyp = verified.protectedHeader.typ;
  } catch {
    return fail(scheme, `${scheme} error="invalid_token"`);
  }
  // Sigilen signs access tokens with typ "at+JWT" (oauth2-core grant-*.ts).
  if (typeof headerTyp !== "string" || headerTyp.toLowerCase() !== "at+jwt") {
    return fail(scheme, `${scheme} error="invalid_token"`);
  }
  if (typeof payload.sub !== "string" || payload.sub === "") {
    return fail(scheme, `${scheme} error="invalid_token"`);
  }

  const cnf = payload.cnf;
  const cnfJkt = isRecord(cnf) && typeof cnf.jkt === "string" ? cnf.jkt : undefined;
  const bound = cnfJkt !== undefined && cnfJkt.length > 0;

  if (bound) {
    if (scheme !== "DPoP") return fail("DPoP", 'DPoP error="invalid_token"');
    const proof = options.headers.dpop;
    if (proof === undefined || proof === "") return fail("DPoP", 'DPoP error="invalid_token"');
    const bad = await verifyProof(proof, token, cnfJkt ?? "", options, now);
    if (bad !== null) return bad;
  } else if (scheme !== "Bearer") {
    return fail("Bearer", 'Bearer error="invalid_token"');
  }

  const scope = typeof payload.scope === "string" ? payload.scope.split(" ").filter((s) => s !== "") : [];
  return {
    ok: true,
    scheme,
    claims: {
      sub: payload.sub,
      scope,
      acr: typeof payload.acr === "string" ? payload.acr : null,
      authTime: typeof payload.auth_time === "number" ? payload.auth_time : null,
      bound,
    },
  };
}

const seenJti = new Map<string, number>();

async function verifyProof(
  proof: string,
  token: string,
  expectedJkt: string,
  options: AuthOptions,
  now: number,
): Promise<AuthFailure | null> {
  let payload: DpopPayload;
  let jwkThumbprint: string;
  try {
    const verified = await jwtVerify<DpopPayload>(proof, EmbeddedJWK, {
      typ: "dpop+jwt",
      algorithms: ALGORITHMS,
    });
    payload = verified.payload;
    const jwk = verified.protectedHeader.jwk;
    if (jwk === undefined) return fail("DPoP", 'DPoP error="invalid_token"');
    jwkThumbprint = await calculateJwkThumbprint(jwk);
  } catch {
    return fail("DPoP", 'DPoP error="invalid_token"');
  }
  const bad = () => fail("DPoP", 'DPoP error="invalid_token"');
  if (payload.htm !== options.method) return bad();
  if (payload.htu !== options.publicUrl + options.path) return bad();
  if (typeof payload.iat !== "number" || Math.abs(now - payload.iat * 1000) > DPOP_PROOF_MAX_AGE_MS) return bad();
  if (payload.ath !== base64urlSha256(token)) return bad();
  if (jwkThumbprint !== expectedJkt) return bad();
  const jti = payload.jti;
  if (typeof jti !== "string" || jti === "") return bad();
  for (const [key, expiry] of seenJti) {
    if (expiry <= now) seenJti.delete(key);
  }
  if (seenJti.has(jti)) return bad();
  seenJti.set(jti, now + JTI_WINDOW_MS);
  return null;
}

export function scopeFailure(scheme: "Bearer" | "DPoP", needed: string): { status: 403; challenge: string; code: string } {
  return { status: 403, challenge: `${scheme} error="insufficient_scope", scope="${needed}"`, code: "insufficient_scope" };
}

export function stepUpFailure(scheme: "Bearer" | "DPoP"): { status: 401; challenge: string; code: string } {
  return {
    status: 401,
    challenge: `${scheme} error="insufficient_user_authentication", acr_values="urn:sigilen:aal:2", max_age=300`,
    code: "insufficient_user_authentication",
  };
}
