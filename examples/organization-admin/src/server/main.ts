import { createServer } from "node:http";
import { createServer as createVite } from "vite";
import { configure, SERVER_OPTIONS } from "./config.js";
import { createListener } from "./node-adapter.js";

/** For development: Vite builds the page as you change it. `start.ts` serves the finished one. */
const { app, origin, port } = await configure();
const server = createServer(SERVER_OPTIONS);
const vite = await createVite({ server: { middlewareMode: true, hmr: { server } }, appType: "spa" });
server.on("request", createListener(app, { origin, otherwise: (req, res) => vite.middlewares(req, res) }));
server.listen(port, "localhost", () => console.log(`${origin} (listens on localhost:${port})`));
