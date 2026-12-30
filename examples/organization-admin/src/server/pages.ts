import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * The files of a built page, read once at the start. An address is looked up among them and never becomes a path on the disk.
 * Every other address without a file ending is the page itself.
 */
export async function createPages(directory: string, origin: string): Promise<(request: Request) => Response | null> {
  const files = new Map<string, { readonly body: Uint8Array<ArrayBuffer>; readonly type: string }>();
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    files.set(`/${relative(directory, file).split(sep).join("/")}`, { body: new Uint8Array(await readFile(file)), type });
  }
  if (!files.has("/index.html")) throw new Error(`There is no page in ${directory}. Run the build first.`);
  return (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    const { pathname } = new URL(request.url);
    const name = files.has(pathname) ? pathname : extname(pathname) === "" ? "/index.html" : null;
    const file = name === null ? undefined : files.get(name);
    if (file === undefined) return null;
    return new Response(request.method === "HEAD" ? null : file.body, {
      headers: {
        "content-type": file.type,
        // Names in assets/ change with their content.
        "cache-control": name?.startsWith("/assets/") === true ? "public, max-age=31536000, immutable" : "no-cache",
        "content-security-policy": POLICY,
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
        ...(origin.startsWith("https:") ? { "strict-transport-security": "max-age=31536000" } : {}),
      },
    });
  };
}
