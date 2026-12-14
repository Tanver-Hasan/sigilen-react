import { createServer } from "node:http";
import { createRemoteJWKSet } from "jose";
import { createApi } from "./app.js";

const issuer = process.env.VERIFYX_ISSUER;
if (issuer === undefined || issuer === "") {
  console.error("VERIFYX_ISSUER is required. Copy .env.example to .env.");
  process.exit(1);
}
const audience = process.env.API_AUDIENCE ?? "https://api.harbor-bank.example";
const publicUrl = process.env.API_PUBLIC_URL ?? "http://localhost:4000";
const allowedOrigin = process.env.APP_ORIGIN ?? "http://localhost:5173";
const port = Number.parseInt(process.env.PORT ?? "4000", 10);

interface Discovery {
  readonly issuer?: string;
  readonly jwks_uri?: string;
}

const wellKnown = new URL("/.well-known/openid-configuration", issuer);
const response = await fetch(wellKnown, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
if (!response.ok) {
  console.error(`Discovery failed: HTTP ${response.status}`);
  process.exit(1);
}
const discovery = (await response.json()) as Discovery;
if (discovery.issuer !== issuer) {
  console.error(`Discovery issuer mismatch: ${String(discovery.issuer)}`);
  process.exit(1);
}
if (typeof discovery.jwks_uri !== "string") {
  console.error("Discovery has no jwks_uri");
  process.exit(1);
}
const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri));
const handler = createApi({ issuer, audience, jwks, publicUrl, allowedOrigin, log: (entry) => console.log(JSON.stringify(entry)) });
createServer((req, res) => {
  handler(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "internal" }));
  });
}).listen(port, () => {
  console.log(`demo api listening on http://localhost:${port} (audience ${audience})`);
});
