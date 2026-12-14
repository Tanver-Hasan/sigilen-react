import type { StepUpChallenge } from "@verifyx/auth";

/** The API answered 401 with an RFC 9470 step-up challenge. */
export class StepUpRequired extends Error {
  readonly acrValues: string | undefined;
  readonly maxAge: number | undefined;
  constructor(challenge: StepUpChallenge) {
    super("This action needs a stronger sign-in.");
    this.name = "StepUpRequired";
    this.acrValues = challenge.acrValues;
    this.maxAge = challenge.maxAge;
  }
}

/** The API answered 403 insufficient_scope. */
export class InsufficientScope extends Error {
  readonly scope: string | undefined;
  constructor(scope: string | undefined) {
    super("This app is not allowed to do that.");
    this.name = "InsufficientScope";
    this.scope = scope;
  }
}

/** Any other API or network failure. Status 0 means the request never got a response. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}
