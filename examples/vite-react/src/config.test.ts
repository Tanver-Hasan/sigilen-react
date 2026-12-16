import { afterEach, describe, expect, it, vi } from "vitest";
import { readConfig } from "./config.js";

const ISSUER = "https://acme.sigilen.example";

function stubBase() {
  vi.stubEnv("VITE_SIGILEN_ISSUER", ISSUER);
  vi.stubEnv("VITE_SIGILEN_CLIENT_ID", "harbor");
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
      expect(result.config.readScope).toBe("accounts:read");
      expect(result.config.transferScope).toBe("transfers:write");
      expect(result.config.scope).toBe("openid profile email offline_access accounts:read transfers:write");
    }
  });

  it("uses the configured resource, API URL and scope when set", () => {
    stubBase();
    vi.stubEnv("VITE_SIGILEN_RESOURCE", "https://api.other.example");
    vi.stubEnv("VITE_BANK_API_URL", "http://localhost:5050");
    vi.stubEnv("VITE_SIGILEN_SCOPE", "openid accounts:read");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.resource).toBe("https://api.other.example");
      expect(result.config.apiUrl).toBe("http://localhost:5050");
      expect(result.config.scope).toBe("openid accounts:read");
    }
  });

  it("uses the scope overrides in both config fields and the default sign-in scope", () => {
    stubBase();
    vi.stubEnv("VITE_BANK_READ_SCOPE", "orders:read");
    vi.stubEnv("VITE_BANK_TRANSFER_SCOPE", "orders:write");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.readScope).toBe("orders:read");
      expect(result.config.transferScope).toBe("orders:write");
      expect(result.config.scope).toBe("openid profile email offline_access orders:read orders:write");
    }
  });

  it("keeps an explicit VITE_SIGILEN_SCOPE over the derived default", () => {
    stubBase();
    vi.stubEnv("VITE_BANK_READ_SCOPE", "orders:read");
    vi.stubEnv("VITE_SIGILEN_SCOPE", "openid orders:read");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.scope).toBe("openid orders:read");
  });

  it("treats an empty override as unset", () => {
    stubBase();
    vi.stubEnv("VITE_BANK_API_URL", "");
    const result = readConfig();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.apiUrl).toBe("http://localhost:4000");
  });

  it("lists the missing issuer and client id", () => {
    vi.stubEnv("VITE_SIGILEN_ISSUER", "");
    vi.stubEnv("VITE_SIGILEN_CLIENT_ID", "");
    const result = readConfig();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missing).toContain("VITE_SIGILEN_ISSUER");
      expect(result.missing).toContain("VITE_SIGILEN_CLIENT_ID");
    }
  });
});
