import { afterEach, describe, expect, it, vi } from "vitest";
import { readConfig } from "./config.js";

const ISSUER = "https://acme.verifyx.example";

function stubBase() {
  vi.stubEnv("VITE_VERIFYX_ISSUER", ISSUER);
  vi.stubEnv("VITE_VERIFYX_CLIENT_ID", "sample");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readConfig", () => {
  it("requires VITE_VERIFYX_API_URL when VITE_VERIFYX_RESOURCE is set", () => {
    stubBase();
    vi.stubEnv("VITE_VERIFYX_RESOURCE", "https://api.tracker.example");
    vi.stubEnv("VITE_VERIFYX_API_URL", "");
    const result = readConfig();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.missing).toContain("VITE_VERIFYX_API_URL");
  });

  it("falls back to issuer/userinfo when no resource is configured", () => {
    stubBase();
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.apiUrl).toBe(`${ISSUER}/userinfo`);
  });

  it("uses the configured API URL when both are set", () => {
    stubBase();
    vi.stubEnv("VITE_VERIFYX_RESOURCE", "https://api.tracker.example");
    vi.stubEnv("VITE_VERIFYX_API_URL", "https://api.tracker.example/orders");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.apiUrl).toBe("https://api.tracker.example/orders");
  });

  it("lists the missing issuer and client id", () => {
    vi.stubEnv("VITE_VERIFYX_ISSUER", "");
    vi.stubEnv("VITE_VERIFYX_CLIENT_ID", "");
    const result = readConfig();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missing).toContain("VITE_VERIFYX_ISSUER");
      expect(result.missing).toContain("VITE_VERIFYX_CLIENT_ID");
    }
  });
});
