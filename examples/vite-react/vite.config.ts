import { defineConfig, loadEnv, type Plugin, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";
import { allowedDiscoveryPaths, DISCOVERY_PREFIX } from "./src/discovery-proxy.js";

/**
 * Dev-only workaround for Tanver-Hasan/VerifyX#2384: the issuer serves
 * discovery and JWKS without CORS for the dev origin, so this middleware
 * relays just those three paths. Everything else stays a direct call.
 */
function discoveryProxy(issuer: string): Plugin {
  const allowed = new Set(allowedDiscoveryPaths(issuer));
  const origin = new URL(issuer).origin;
  return {
    name: "verifyx-discovery-proxy",
    configureServer(server) {
      server.middlewares.use(DISCOVERY_PREFIX, (req, res) => {
        const path = new URL(req.url ?? "/", "http://localhost").pathname;
        if (req.method !== "GET" || !allowed.has(path)) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(10_000) }).then(
          async (upstream) => {
            res.statusCode = upstream.status;
            const contentType = upstream.headers.get("content-type");
            if (contentType !== null) res.setHeader("content-type", contentType);
            const cacheControl = upstream.headers.get("cache-control");
            if (cacheControl !== null) res.setHeader("cache-control", cacheControl);
            res.end(Buffer.from(await upstream.arrayBuffer()));
          },
          () => {
            res.statusCode = 502;
            res.end("Bad gateway");
          },
        );
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const issuer = env.VITE_VERIFYX_ISSUER;
  const plugins: PluginOption[] = [react()];
  if (issuer !== undefined && issuer !== "") {
    try {
      const url = new URL(issuer);
      if (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
        plugins.push(discoveryProxy(issuer));
      }
    } catch {
      // Invalid issuer URL: the app's setup screen reports it instead.
    }
  }
  return { plugins };
});
