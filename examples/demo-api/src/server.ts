import { createServer } from "node:http";
import { createRemoteJWKSet } from "jose";
import { createApi } from "./app.js";

const issuer = process.env.VERIFYX_ISSUER;
if (issuer === undefined || issuer === "") {
  console.error("VERIFYX_ISSUER is required. Copy .env.example to .env.");
  process.exit(1);
}
const audience = process.env.API_AUDIENCE ?? "https://api.harbor-bank.example";
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

let publicOrigin: string;
try {
  const parsed = new URL(process.env.API_PUBLIC_URL ?? "http://localhost:4000");
  const bare = parsed.pathname === "/" && parsed.search === "" && parsed.hash === "";
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !bare) {
    throw new Error("must be a bare http(s) origin, e.g. http://localhost:4000");
  }
  publicOrigin = parsed.origin;
} catch (error: unknown) {
  console.error(`API_PUBLIC_URL is invalid: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const allowedOrigin = process.env.APP_ORIGIN ?? "http://localhost:5173";
const readScope = process.env.READ_SCOPE ?? "accounts:read";
const transferScope = process.env.TRANSFER_SCOPE ?? "transfers:write";
const port = Number.parseInt(process.env.PORT ?? "4000", 10);

const wellKnown = new URL("/.well-known/openid-configuration", issuer);
const response = await fetch(wellKnown, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
if (!response.ok) {
  console.error(`Discovery failed: HTTP ${response.status}`);
  process.exit(1);
}
const discovery: unknown = await response.json();
const discoveredIssuer = isRecord(discovery) && typeof discovery.issuer === "string" ? discovery.issuer : undefined;
const jwksUri = isRecord(discovery) && typeof discovery.jwks_uri === "string" ? discovery.jwks_uri : undefined;
if (discoveredIssuer !== issuer) {
  console.error(`Discovery issuer mismatch: ${String(discoveredIssuer)}`);
  process.exit(1);
}
if (jwksUri === undefined) {
  console.error("Discovery has no jwks_uri");
  process.exit(1);
}
const jwks = createRemoteJWKSet(new URL(jwksUri));
const handler = createApi({ issuer, audience, jwks, publicUrl: publicOrigin, allowedOrigin, readScope, transferScope, log: (entry) => console.log(JSON.stringify(entry)) });
createServer((req, res) => {
  handler(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "internal" }));
  });
}).listen(port, () => {
  console.log(`demo api listening on http://localhost:${port} (audience ${audience})`);
});
