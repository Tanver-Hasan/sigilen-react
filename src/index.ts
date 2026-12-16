"use client";

export { SigilenProvider, type SigilenProviderProps } from "./provider.js";
export { useAuth, useAuthClient, useSession, type AuthAction, type UseAuthResult } from "./hooks.js";
export { useHandleRedirect, type HandleRedirectState } from "./use-handle-redirect.js";
export { useGrant, type UseGrantRequest, type UseGrantResult } from "./use-grant.js";
export { useHasScope } from "./use-has-scope.js";
export { RequireAuth, type RequireAuthProps } from "./require-auth.js";
export { useOrganization, type UseOrganizationResult } from "./use-organization.js";
export type { AuthClient, AuthError, ClientError, Grant, LoginOptions, LoginResult, LogoutOptions, OrganizationClaims, SessionSnapshot, StepUpOptions, User } from "@sigilen/auth";
