import { useEffect, useState } from "react";
import { isAuthorizationCallback } from "@sigilen/auth";
import type { AuthError, LoginResult } from "@sigilen/auth";
import { useClient } from "./context.js";
import { finishRedirectOnce, toAuthError } from "./redirect.js";

export interface HandleRedirectState {
  readonly status: "loading" | "done" | "error";
  readonly result: LoginResult | null;
  readonly error: AuthError | null;
}

const LOADING: HandleRedirectState = { status: "loading", result: null, error: null };

export function useHandleRedirect(): HandleRedirectState {
  const client = useClient("useHandleRedirect");
  const [state, setState] = useState<HandleRedirectState>(LOADING);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    if (!isAuthorizationCallback(url)) {
      setState({ status: "done", result: null, error: null });
      return;
    }
    let active = true;
    finishRedirectOnce(client, url).then(
      (result) => {
        if (active) setState({ status: "done", result, error: null });
      },
      (error: unknown) => {
        if (active) setState({ status: "error", result: null, error: toAuthError(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [client]);
  return state;
}
