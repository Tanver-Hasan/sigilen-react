import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
/** More than any request of this app needs. */
const MAX_BODY_BYTES = 128 * 1024;

export interface ListenerOptions {
  /** Where the browser opens the app. Addresses are made with it, never with the Host header. */
  readonly origin: string;
  /** For addresses that the app leaves alone. Without it they are not found. */
  readonly otherwise?: (req: IncomingMessage, res: ServerResponse) => void;
}

/**
 * Serves `app` on a Node.js server. Nothing that a request does can end the process: every step, also reading the request
 * and sending the answer, is inside `serve`.
 */
export function createListener(app: (request: Request) => Promise<Response | null>, { origin, otherwise }: ListenerOptions): RequestListener {
  async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!METHODS.includes(req.method ?? "")) return refuse(req, res, 405, { allow: METHODS.join(", ") });
    if (Number(req.headers["content-length"] ?? 0) > MAX_BODY_BYTES) return refuse(req, res, 413);
    const response = await app(toRequest(req, origin));
    if (response !== null) await sendResponse(req, response, res);
    else if (otherwise !== undefined && (req.method === "GET" || req.method === "HEAD")) otherwise(req, res);
    else refuse(req, res, 404);
  }
  return (req, res) => {
    res.on("error", () => res.destroy());
    serve(req, res).catch(() => {
      if (res.headersSent) res.destroy();
      else refuse(req, res, 500);
    });
  };
}

function toRequest(req: IncomingMessage, origin: string): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const method = req.method ?? "GET";
  const path = (req.url ?? "/").replace(/^[^/].*$/, "/").replace(/^\/{2,}/, "/");
  const init = { method, headers };
  if (method === "GET" || method === "HEAD") return new Request(`${origin}${path}`, init);
  return new Request(`${origin}${path}`, Object.assign(init, { body: bodyOf(req), duplex: "half" }));
}

/** Reads from the connection only when the app asks for more, and never more than the limit. */
function bodyOf(req: IncomingMessage): ReadableStream<Uint8Array> {
  // The connection stays open when the app stops reading, so that it can still answer.
  const chunks = req.iterator({ destroyOnReturn: false });
  let size = 0;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await chunks.next();
        if (done === true) return controller.close();
        const chunk = new Uint8Array(value);
        size += chunk.byteLength;
        if (size > MAX_BODY_BYTES) throw new Error("The body is too large.");
        controller.enqueue(chunk);
      },
      async cancel() {
        await chunks.return?.();
      },
    },
    { highWaterMark: 0 },
  );
}

async function sendResponse(req: IncomingMessage, response: Response, res: ServerResponse): Promise<void> {
  const body = Buffer.from(await response.arrayBuffer());
  const headers: Record<string, string | string[]> = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) headers["set-cookie"] = cookies;
  send(req, res, response.status, headers, body);
}

function refuse(req: IncomingMessage, res: ServerResponse, status: number, headers: Record<string, string> = {}): void {
  send(req, res, status, { "cache-control": "no-store", ...headers });
}

function send(req: IncomingMessage, res: ServerResponse, status: number, headers: Record<string, string | string[]>, body?: Buffer): void {
  // An answer before the end of the request closes the connection. The rest of the request is not read.
  res.writeHead(status, req.complete || !hasBody(req) ? headers : { ...headers, connection: "close" });
  res.end(body);
}

function hasBody({ headers }: IncomingMessage): boolean {
  return headers["transfer-encoding"] !== undefined || Number(headers["content-length"] ?? 0) > 0;
}
