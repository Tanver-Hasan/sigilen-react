import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isAuthorizationCallback } from "@sigilen/auth";
import type { AuthClient, AuthError, LoginResult } from "@sigilen/auth";
import { SigilenContext, type SigilenContextValue } from "./context.js";
import { claimRedemption, defaultOnRedirect, finishRedirectOnce, pendingRedemption, toAuthError } from "./redirect.js";

export interface SigilenProviderProps {
  readonly client: AuthClient;
  readonly onRedirect?: (result: LoginResult) => void;
  readonly handleRedirect?: boolean;
  readonly children?: ReactNode;
}

export function SigilenProvider({ client, onRedirect, handleRedirect = true, children }: SigilenProviderProps) {
  const [redirectError, setRedirectError] = useState<AuthError | null>(null);
  const [redirecting, setRedirecting] = useState(
    () =>
      handleRedirect &&
      typeof window !== "undefined" &&
      (pendingRedemption(client) !== undefined || isAuthorizationCallback(window.location.href)),
  );
  const onRedirectRef = useRef(onRedirect);
  onRedirectRef.current = onRedirect;

  useEffect(() => {
    if (handleRedirect === false || typeof window === "undefined") {
      setRedirecting(false);
      return;
    }
    const url = window.location.href;
    const redemption = isAuthorizationCallback(url) ? finishRedirectOnce(client, url) : pendingRedemption(client);
    if (redemption === undefined) {
      setRedirecting(false);
      return;
    }
    let active = true;
    redemption.then(
      (result) => {
        if (!active) return;
        setRedirecting(false);
        if (!claimRedemption(redemption)) return;
        setRedirectError(null);
        if (result !== null) (onRedirectRef.current ?? defaultOnRedirect)(result);
      },
      (error: unknown) => {
        if (!active) return;
        setRedirecting(false);
        if (!claimRedemption(redemption)) return;
        setRedirectError(toAuthError(error));
      },
    );
    return () => {
      active = false;
    };
  }, [client, handleRedirect]);

  const value = useMemo<SigilenContextValue>(() => ({ client, redirectError, redirecting }), [client, redirectError, redirecting]);
  return <SigilenContext.Provider value={value}>{children}</SigilenContext.Provider>;
}
