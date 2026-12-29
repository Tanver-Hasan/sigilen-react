import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, it } from "vitest";

const require = createRequire(import.meta.url);
const repoRoot = join(import.meta.dirname, "..");
// Inside the repo so Node resolves react and @sigilen/auth from node_modules.
mkdirSync(join(repoRoot, "node_modules", ".cache"), { recursive: true });
const outDir = mkdtempSync(join(repoRoot, "node_modules", ".cache", "sigilen-react-build-"));

execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.build.json", "--outDir", outDir], {
  cwd: repoRoot,
  stdio: "pipe",
});

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

describe("the package build", () => {
  it('"use client" survives the build', () => {
    for (const entry of ["index.js", "org-admin/index.js"]) {
      const emitted = readFileSync(join(outDir, entry), "utf8");
      assert.ok(emitted.startsWith('"use client";'), `dist/${entry} must start with "use client"; got: ${emitted.slice(0, 80)}`);
    }
  });

  it("the built package imports and exposes its API", async () => {
    const mod: Record<string, unknown> = await import(pathToFileURL(join(outDir, "index.js")).href);
    assert.equal(typeof mod["SigilenProvider"], "function");
    assert.equal(typeof mod["useAuth"], "function");
    assert.equal(typeof mod["useSession"], "function");
    assert.equal(typeof mod["useAuthClient"], "function");
  });

  it("the organization administration entry imports on its own", async () => {
    const mod: Record<string, unknown> = await import(pathToFileURL(join(outDir, "org-admin", "index.js")).href);
    assert.equal(typeof mod["OrganizationAdminProvider"], "function");
    assert.equal(typeof mod["MemberList"], "function");
    assert.equal(typeof mod["createOrganizationApi"], "function");
  });
});
