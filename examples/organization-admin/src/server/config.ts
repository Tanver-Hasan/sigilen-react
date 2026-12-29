import { createApp } from "./app.js";

function setting(name: string): string {
  const value = process.env[name] ?? "";
  if (value === "" || value.includes("<")) {
    console.error(`${name} is required. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

/** The app with the settings of the environment, for both servers. */
export async function configure() {
  const origin = new URL(process.env.APP_ORIGIN ?? "http://localhost:5174").origin;
  const app = createApp({
    issuer: setting("SIGILEN_ISSUER"),
    clientId: setting("SIGILEN_CLIENT_ID"),
    clientSecret: setting("SIGILEN_CLIENT_SECRET"),
    origin,
    // Made at the start and gone at the end, as the sessions are. A server that keeps its sessions keeps this key too.
    dpopKey: await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]),
    log: (entry) => console.log(JSON.stringify(entry)),
  });
  return { app, origin, port: Number.parseInt(process.env.PORT ?? "5174", 10) };
}

/** A request that takes longer than this to arrive is cut off. */
export const SERVER_OPTIONS = { requestTimeout: 30_000, headersTimeout: 10_000 };
