import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AuthClient, LoginOptions, LoginResult, LogoutOptions, SessionSnapshot, StepUpOptions } from "@verifyx/auth";
import { useClient } from "./context.js";

export type AuthAction = "login" | "popup" | "logout" | "stepUp";

export interface UseAuthResult extends SessionSnapshot {
  readonly isLoading: boolean;
  readonly isAuthenticated: boolean;
  readonly pending: AuthAction | null;
  login(options?: LoginOptions): Promise<void>;
  loginWithPopup(options?: LoginOptions): Promise<LoginResult>;
  logout(options?: LogoutOptions): Promise<void>;
  stepUp(options?: StepUpOptions): Promise<void>;
}

export function useAuthClient(): AuthClient {
  return useClient("useAuthClient");
}

export function useSession(): SessionSnapshot {
  const client = useClient("useSession");
  return useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot);
}

export function useAuth(): UseAuthResult {
  const client = useClient("useAuth");
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getServerSnapshot);
  const [pending, setPending] = useState<AuthAction | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    <T,>(action: AuthAction, call: () => Promise<T>): Promise<T> => {
      if (mounted.current) setPending(action);
      const settle = () => {
        if (mounted.current) setPending((current) => (current === action ? null : current));
      };
      return call().then(
        (value) => {
          settle();
          return value;
        },
        (error: unknown) => {
          settle();
          throw error;
        },
      );
    },
    [],
  );

  const login = useCallback((options?: LoginOptions) => run("login", () => client.startLogin(options)), [client, run]);
  const loginWithPopup = useCallback((options?: LoginOptions) => run("popup", () => client.startLoginPopup(options)), [client, run]);
  const logout = useCallback((options?: LogoutOptions) => run("logout", () => client.logout(options)), [client, run]);
  const stepUp = useCallback((options?: StepUpOptions) => run("stepUp", () => client.stepUp(options)), [client, run]);

  return useMemo(
    () => ({
      ...snapshot,
      isLoading: snapshot.status === "loading",
      isAuthenticated: snapshot.status === "authenticated",
      pending,
      login,
      loginWithPopup,
      logout,
      stepUp,
    }),
    [snapshot, pending, login, loginWithPopup, logout, stepUp],
  );
}
