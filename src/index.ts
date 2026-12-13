"use client";

export { VerifyXProvider, type VerifyXProviderProps } from "./provider.js";
export { useAuth, useAuthClient, useSession, type AuthAction, type UseAuthResult } from "./hooks.js";
export { useHandleRedirect, type HandleRedirectState } from "./use-handle-redirect.js";
export type { AuthClient, AuthError, ClientError, LoginOptions, LoginResult, LogoutOptions, SessionSnapshot, StepUpOptions, User } from "@verifyx/auth";
