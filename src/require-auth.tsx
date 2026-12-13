import { useEffect, useRef, useState, type ReactNode } from "react";
import { isAuthorizationCallback, safeReturnTo, type AuthError, type LoginOptions } from "@verifyx/auth";
import { useAuth } from "./hooks.js";
import { toAuthError } from "./redirect.js";

export interface RequireAuthProps {
  readonly children?: ReactNode;
  readonly fallback?: ReactNode;
  readonly errorFallback?: (error: AuthError) => ReactNode;
  readonly loginOptions?: Omit<LoginOptions, "appState">;
  readonly returnTo?: string;
}

export function RequireAuth({ children, fallback, errorFallback, loginOptions, returnTo }: RequireAuthProps) {
  const { isAuthenticated, status, redirectError, redirecting, pending, login } = useAuth();
  const started = useRef(false);
  const [loginError, setLoginError] = useState<AuthError | null>(null);

  useEffect(() => {
    if (started.current) return;
    if (status !== "anonymous") return;
    if (redirectError !== null) return;
    if (redirecting) return;
    if (typeof window !== "undefined" && isAuthorizationCallback(window.location.href)) return;
    if (pending !== null) return;
    started.current = true;
    const appState = safeReturnTo(returnTo ?? window.location.pathname + window.location.search + window.location.hash, "/");
    login({ ...loginOptions, appState }).then(undefined, (error: unknown) => {
      setLoginError(toAuthError(error));
    });
  }, [status, redirectError, redirecting, pending, login, loginOptions, returnTo]);

  if (isAuthenticated) return <>{children}</>;
  const error = redirectError ?? loginError;
  if (error !== null && errorFallback !== undefined) {
    return <div role="alert">{errorFallback(error)}</div>;
  }
  return (
    <div role="status" aria-live="polite">
      {fallback ?? null}
    </div>
  );
}
