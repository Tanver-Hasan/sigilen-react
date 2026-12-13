import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, it } from "vitest";

const require = createRequire(import.meta.url);
const outDir = mkdtempSync(join(tmpdir(), "verifyx-react-build-"));

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

describe("the package build", () => {
  it('"use client" survives the build', () => {
    execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.build.json", "--outDir", outDir], {
      cwd: join(import.meta.dirname, ".."),
      stdio: "pipe",
    });
    const emitted = readFileSync(join(outDir, "index.js"), "utf8");
    assert.ok(emitted.startsWith('"use client";'), `dist/index.js must start with "use client"; got: ${emitted.slice(0, 80)}`);
  });
});
