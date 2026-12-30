import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { configure, SERVER_OPTIONS } from "./config.js";
import { createListener } from "./node-adapter.js";
import { createPages } from "./pages.js";

/** The finished page from `dist`, after `npm run build`. Put your HTTPS address in front and set it as APP_ORIGIN. */
const { app, origin, port } = await configure();
const pages = await createPages(fileURLToPath(new URL("../../dist", import.meta.url)), origin);
const server = createServer(SERVER_OPTIONS, createListener(async (request) => (await app(request)) ?? pages(request), { origin }));
server.listen(port, "localhost", () => console.log(`${origin} (listens on localhost:${port})`));
