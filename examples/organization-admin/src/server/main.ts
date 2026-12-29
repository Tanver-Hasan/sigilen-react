import { createServer } from "node:http";
import { createServer as createVite } from "vite";
import { createApp } from "./app.js";
import { sendResponse, toRequest } from "./node-adapter.js";

function setting(name: string): string {
  const value = process.env[name] ?? "";
  if (value === "" || value.includes("<")) {
    console.error(`${name} is required. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

const origin = new URL(process.env.APP_ORIGIN ?? "http://localhost:5174").origin;
const port = Number.parseInt(process.env.PORT ?? "5174", 10);

const app = createApp({
  issuer: setting("SIGILEN_ISSUER"),
  clientId: setting("SIGILEN_CLIENT_ID"),
  clientSecret: setting("SIGILEN_CLIENT_SECRET"),
  origin,
  // Made at the start and gone at the end, as the sessions are. A server that keeps its sessions keeps this key too.
  dpopKey: await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]),
  log: (entry) => console.log(JSON.stringify(entry)),
});

const server = createServer();
const vite = await createVite({ server: { middlewareMode: true, hmr: { server } }, appType: "spa" });
server.on("request", (req, res) => {
  app(toRequest(req, origin)).then(
    async (response) => {
      if (response === null) vite.middlewares(req, res);
      else await sendResponse(response, res);
    },
    () => {
      res.statusCode = 500;
      res.end();
    },
  );
});
server.listen(port, "localhost", () => console.log(`${origin} (listens on localhost:${port})`));
