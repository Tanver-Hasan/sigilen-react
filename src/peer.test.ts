import { describe, expect, it } from "vitest";
import type { AuthClient } from "@sigilen/auth";

describe("@sigilen/auth peer", () => {
  it("resolves with its types", () => {
    const client: AuthClient | undefined = undefined;
    expect(client).toBeUndefined();
  });
});
