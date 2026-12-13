import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, it } from "vitest";

const require = createRequire(import.meta.url);
const repoRoot = join(import.meta.dirname, "..");
// Inside the repo so Node resolves react and @verifyx/auth from node_modules.
mkdirSync(join(repoRoot, "node_modules", ".cache"), { recursive: true });
const outDir = mkdtempSync(join(repoRoot, "node_modules", ".cache", "verifyx-react-build-"));

execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.build.json", "--outDir", outDir], {
  cwd: repoRoot,
  stdio: "pipe",
});

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

describe("the package build", () => {
  it('"use client" survives the build', () => {
    const emitted = readFileSync(join(outDir, "index.js"), "utf8");
    assert.ok(emitted.startsWith('"use client";'), `dist/index.js must start with "use client"; got: ${emitted.slice(0, 80)}`);
  });

  it("the built package imports and exposes its API", async () => {
    const mod: Record<string, unknown> = await import(pathToFileURL(join(outDir, "index.js")).href);
    assert.equal(typeof mod["VerifyXProvider"], "function");
    assert.equal(typeof mod["useAuth"], "function");
    assert.equal(typeof mod["useSession"], "function");
    assert.equal(typeof mod["useAuthClient"], "function");
  });
});
