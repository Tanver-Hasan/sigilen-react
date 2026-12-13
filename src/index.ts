"use client";

export { VerifyXProvider, type VerifyXProviderProps } from "./provider.jsx";
export { useAuth, useAuthClient, useSession, type AuthAction, type UseAuthResult } from "./hooks.js";
export type { AuthClient, ClientError, LoginOptions, LoginResult, LogoutOptions, SessionSnapshot, StepUpOptions, User } from "@verifyx/auth";
