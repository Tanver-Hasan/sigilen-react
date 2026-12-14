import { afterEach, describe, expect, it, vi } from "vitest";
import { readConfig } from "./config.js";

const ISSUER = "https://acme.verifyx.example";

function stubBase() {
  vi.stubEnv("VITE_VERIFYX_ISSUER", ISSUER);
  vi.stubEnv("VITE_VERIFYX_CLIENT_ID", "harbor");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readConfig", () => {
  it("defaults the resource, API URL and scope for Harbor Bank", () => {
    stubBase();
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.resource).toBe("https://api.harbor-bank.example");
      expect(result.config.apiUrl).toBe("http://localhost:4000");
      expect(result.config.scope).toBe("openid profile email offline_access accounts:read transfers:write");
    }
  });

  it("uses the configured resource, API URL and scope when set", () => {
    stubBase();
    vi.stubEnv("VITE_VERIFYX_RESOURCE", "https://api.other.example");
    vi.stubEnv("VITE_BANK_API_URL", "http://localhost:5050");
    vi.stubEnv("VITE_VERIFYX_SCOPE", "openid accounts:read");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.resource).toBe("https://api.other.example");
      expect(result.config.apiUrl).toBe("http://localhost:5050");
      expect(result.config.scope).toBe("openid accounts:read");
    }
  });

  it("treats an empty override as unset", () => {
    stubBase();
    vi.stubEnv("VITE_BANK_API_URL", "");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.apiUrl).toBe("http://localhost:4000");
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
