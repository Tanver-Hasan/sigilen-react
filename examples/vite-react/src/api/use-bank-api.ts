import { useCallback, useEffect, useRef } from "react";
import { stepUpChallenge, type Grant } from "@verifyx/auth";
import { useGrant } from "@verifyx/react";
import { readConfig } from "../config.js";
import { ApiError, InsufficientScope, StepUpRequired } from "./errors.js";

export interface CallInit {
  readonly method?: string;
  readonly body?: unknown;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export type Guard<T> = (value: unknown) => T | null;

export interface BankApi {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly error: Error | null;
  retry(): void;
  call<T>(path: string, guard: Guard<T>, init?: CallInit): Promise<T>;
}

const SCOPE_RE = /error="insufficient_scope"[^,]*(?:scope="([^"]*)")?|scope="([^"]*)"/;

function scopeParam(header: string | null): string | undefined {
  if (header === null) return undefined;
  const match = SCOPE_RE.exec(header);
  const value = match?.[1] ?? match?.[2];
  return value === undefined || value === "" ? undefined : value;
}

async function errorBody(response: Response): Promise<{ code: string; message: string | undefined }> {
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === "object" && parsed !== null) {
      const code = (parsed as { error?: unknown }).error;
      const message = (parsed as { message?: unknown }).message;
      return {
        code: typeof code === "string" ? code : "http_error",
        message: typeof message === "string" ? message : undefined,
      };
    }
  } catch {
    // Not JSON; fall through to a generic code.
  }
  return { code: "http_error", message: undefined };
}

export function useBankApi(): BankApi {
  const configResult = readConfig();
  const apiUrl = configResult.ok ? configResult.config.apiUrl : "";
  const resource = configResult.ok ? configResult.config.resource : "";
  const origin = apiUrl === "" ? "" : new URL(apiUrl).origin;
  const { status, grant, error, retry } = useGrant({ resource, allowedOrigins: [origin] });

  // Queries mount before the grant resolves; park their calls until it does.
  const grantWaiters = useRef<{ resolve(grant: Grant): void; reject(error: Error): void }[]>([]);
  useEffect(() => {
    if (grant !== null) grantWaiters.current.splice(0).forEach((waiter) => waiter.resolve(grant));
    if (status === "error") {
      const failure = error ?? new ApiError(0, "grant_error", "The API grant could not be created.");
      grantWaiters.current.splice(0).forEach((waiter) => waiter.reject(failure));
    }
  }, [grant, status, error]);
  const awaitGrant = useCallback((): Promise<Grant> => {
    if (grant !== null) return Promise.resolve(grant);
    if (status === "error") return Promise.reject(error ?? new ApiError(0, "grant_error", "The API grant could not be created."));
    return new Promise((resolve, reject) => grantWaiters.current.push({ resolve, reject }));
  }, [grant, status, error]);

  const call = useCallback(
    async <T,>(path: string, guard: Guard<T>, init: CallInit = {}): Promise<T> => {
      const liveGrant = await awaitGrant();
      const headers = new Headers();
      if (init.body !== undefined) headers.set("content-type", "application/json");
      if (init.idempotencyKey !== undefined) headers.set("idempotency-key", init.idempotencyKey);
      let response: Response;
      try {
        response = await liveGrant.fetch(apiUrl + path, {
          method: init.method ?? "GET",
          headers,
          ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
          ...(init.signal !== undefined ? { signal: init.signal } : {}),
        });
      } catch (cause: unknown) {
        if (cause instanceof Error && cause.name === "AbortError") throw cause;
        throw new ApiError(0, "network_error", cause instanceof Error ? cause.message : String(cause));
      }
      const challenge = stepUpChallenge(response);
      if (challenge !== null) throw new StepUpRequired(challenge);
      if (!response.ok) {
        const authenticate = response.headers.get("www-authenticate");
        if (response.status === 403 && authenticate !== null && authenticate.includes("insufficient_scope")) {
          throw new InsufficientScope(scopeParam(authenticate));
        }
        const body = await errorBody(response);
        throw new ApiError(response.status, body.code, body.message ?? `Request failed (${response.status}).`);
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new ApiError(response.status, "invalid_response", "The API did not answer with JSON.");
      }
      const data = guard(payload);
      if (data === null) throw new ApiError(response.status, "invalid_response", "The API answered with an unexpected shape.");
      return data;
    },
    [awaitGrant, apiUrl],
  );

  return { status, error, retry, call };
}
