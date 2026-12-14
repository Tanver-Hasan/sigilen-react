import { describe, expect, it } from "vitest";
import { proxiedDiscoveryUrl } from "./discovery-proxy.js";

const ISSUER = "https://acme.verifyx.example";

describe("proxiedDiscoveryUrl", () => {
  it("maps the three discovery and JWKS paths to the proxy", () => {
    for (const path of ["/.well-known/openid-configuration", "/.well-known/oauth-authorization-server", "/.well-known/jwks.json"]) {
      expect(proxiedDiscoveryUrl(`${ISSUER}${path}`, ISSUER)).toBe(`/__verifyx-discovery${path}`);
    }
  });

  it("returns null for endpoints that must stay direct CORS calls", () => {
    for (const url of [
      `${ISSUER}/token`,
      `${ISSUER}/userinfo`,
      `${ISSUER}/revoke`,
      `${ISSUER}/authorize`,
      `https://other.example/.well-known/openid-configuration`,
      `https://acme.verifyx.example.evil.example/.well-known/openid-configuration`,
      `${ISSUER}/.well-known/openid-configuration/extra`,
      "not a url",
    ]) {
      expect(proxiedDiscoveryUrl(url, ISSUER)).toBe(null);
    }
  });

  it("maps correctly when the issuer has a path prefix", () => {
    const issuer = `${ISSUER}/tenant/one`;
    expect(proxiedDiscoveryUrl(`${ISSUER}/tenant/one/.well-known/openid-configuration`, issuer)).toBe(
      "/__verifyx-discovery/tenant/one/.well-known/openid-configuration",
    );
    expect(proxiedDiscoveryUrl(`${ISSUER}/.well-known/openid-configuration`, issuer)).toBe(null);
  });
});
