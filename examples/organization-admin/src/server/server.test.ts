import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type RequestListener } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { createListener } from "./node-adapter.js";
import { createPages } from "./pages.js";

const ORIGIN = "https://app.example";

async function listen(listener: RequestListener) {
  const server = createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  after(() => {
    server.closeAllConnections();
    server.close();
  });
  /** Sends the text as it is, and `more` again and again until the other side has had enough. */
  const raw = (text: string, more?: string) =>
    new Promise<{ readonly answer: string; readonly sent: number }>((resolve) => {
      let answer = "";
      let sent = 0;
      const socket = connect(port, "127.0.0.1", () => socket.write(text));
      const timer = more === undefined ? undefined : setInterval(() => {
        // Only what the server takes: a server that reads without limit never makes this wait.
        if (socket.connecting || socket.writableNeedDrain || socket.destroyed) return;
        socket.write(more);
        sent += more.length;
      }, 1);
      socket.setTimeout(3_000, () => socket.destroy());
      socket.on("data", (chunk) => (answer += chunk.toString()));
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        clearInterval(timer);
        resolve({ answer, sent });
      });
    });
  return { url: `http://127.0.0.1:${port}`, raw };
}

const request = (line: string, ...headers: string[]) => [`${line} HTTP/1.1`, "Host: x", ...headers, "", ""].join("\r\n");
const CHUNK = `4000\r\n${"a".repeat(0x4000)}\r\n`;

describe("the Node.js server", () => {
  it("answers a method that it does not know, and goes on", async () => {
    const { url, raw } = await listen(createListener(async () => new Response("ok"), { origin: ORIGIN }));
    for (const method of ["TRACE", "OPTIONS", "PROPFIND"]) {
      const { answer } = await raw(request(`${method} /`, "Connection: close"));
      assert.match(answer, /^HTTP\/1\.1 405 /);
      assert.match(answer, /allow: GET, HEAD, POST, PUT, PATCH, DELETE/i);
    }
    assert.equal(await (await fetch(url)).text(), "ok");
  });

  it("an app that fails, and an answer that fails, do not end the process", async () => {
    const broken = new ReadableStream({ pull: () => Promise.reject(new Error("x")) });
    const { url } = await listen(
      createListener(async ({ url: address }) => {
        if (address.endsWith("/throws")) throw new Error("secret detail");
        return address.endsWith("/breaks") ? new Response(broken) : new Response("ok");
      }, { origin: ORIGIN }),
    );
    for (const path of ["/throws", "/breaks"]) {
      const response = await fetch(url + path);
      assert.deepEqual([response.status, await response.text()], [500, ""]);
    }
    assert.equal((await fetch(url)).status, 200);
  });

  it("does not read a body that the app does not ask for", async () => {
    const { raw } = await listen(createListener(async () => new Response("no", { status: 403 }), { origin: ORIGIN }));
    const { answer, sent } = await raw(request("POST /", "Transfer-Encoding: chunked"), CHUNK);
    assert.match(answer, /^HTTP\/1\.1 403 /);
    assert.match(answer, /connection: close/i);
    assert.ok(sent < 8 * 1024 * 1024, `took ${sent}`);
  });

  it("stops reading an endless body at the limit, and answers", async () => {
    let read = 0;
    const { raw } = await listen(
      createListener(async ({ body }) => {
        const reader = body?.getReader();
        for (let part = await reader?.read(); part?.value !== undefined; part = await reader?.read()) read += part.value.byteLength;
        return new Response("all of it");
      }, { origin: ORIGIN }),
    );
    const { answer } = await raw(request("POST /", "Transfer-Encoding: chunked"), CHUNK);
    assert.match(answer, /^HTTP\/1\.1 500 /);
    assert.ok(read <= 128 * 1024, `read ${read}`);
  });

  it("refuses a body that says it is too large, without asking the app", async () => {
    let asked = false;
    const { raw } = await listen(createListener(async () => ((asked = true), null), { origin: ORIGIN }));
    assert.match((await raw(request("POST /", "Content-Length: 999999999"))).answer, /^HTTP\/1\.1 413 /);
    assert.equal(asked, false);
  });

  it("hands over the body and the address, and sends every cookie", async () => {
    const { url } = await listen(
      createListener(async (incoming) => {
        const headers = new Headers([["set-cookie", "a=1"], ["set-cookie", "b=2"]]);
        return Response.json({ url: incoming.url, body: await incoming.text() }, { headers });
      }, { origin: ORIGIN }),
    );
    const response = await fetch(`${url}/x?y=1`, { method: "POST", body: "hello" });
    assert.deepEqual(await response.json(), { url: `${ORIGIN}/x?y=1`, body: "hello" });
    assert.deepEqual(response.headers.getSetCookie(), ["a=1", "b=2"]);
  });
});

describe("the finished page", () => {
  it("serves its files with a policy, and nothing beside them", async () => {
    const root = await mkdtemp(join(tmpdir(), "page-"));
    after(() => rm(root, { recursive: true }));
    await mkdir(join(root, "dist/assets"), { recursive: true });
    await writeFile(join(root, "dist/index.html"), "<p>page</p>");
    await writeFile(join(root, "dist/assets/a.js"), "1");
    await writeFile(join(root, "secret.txt"), "secret");
    const pages = await createPages(join(root, "dist"), ORIGIN);
    const { url, raw } = await listen(createListener(async (incoming) => pages(incoming), { origin: ORIGIN }));

    const page = await fetch(`${url}/settings`);
    assert.equal(await page.text(), "<p>page</p>");
    assert.match(page.headers.get("content-security-policy") ?? "", /default-src 'none'; script-src 'self';.*frame-ancestors 'none'/);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    assert.match(page.headers.get("strict-transport-security") ?? "", /max-age/);
    const script = await fetch(`${url}/assets/a.js`);
    assert.match(script.headers.get("content-type") ?? "", /javascript/);
    assert.match(script.headers.get("cache-control") ?? "", /immutable/);
    assert.equal((await fetch(`${url}/assets/b.js`)).status, 404);
    for (const path of ["/../secret.txt", "/..%2fsecret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"]) {
      assert.equal((await raw(request(`GET ${path}`, "Connection: close"))).answer.includes("secret"), false);
    }
    await assert.rejects(createPages(join(root, "dist/assets"), ORIGIN), /Run the build first/);
  });
});
