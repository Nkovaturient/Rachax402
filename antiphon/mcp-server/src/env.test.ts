/**
 * Hermetic tests for the .env loader. They never read the package's real .env: they load throwaway files from a
 * temp directory into plain objects.
 *
 * Run: npm test
 */

import "./test-support/hermetic.js";
import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PACKAGE_ENV_FILE, loadDotEnv } from "./lib/env.js";

const src = dirname(fileURLToPath(import.meta.url));

let dir: string;
before(() => {
  dir = mkdtempSync(join(tmpdir(), "antiphon-env-"));
});
after(() => rmSync(dir, { recursive: true, force: true }));

let counter = 0;
/** A throwaway dotenv file. Never named plain `.env`. */
function fileWith(contents: string): string {
  const file = join(dir, `values-${counter++}.env`);
  writeFileSync(file, contents);
  return file;
}

describe("loadDotEnv", () => {
  it("loads values that exist only in the file", () => {
    const target: Record<string, string | undefined> = {};
    loadDotEnv(fileWith("BASE_RPC_URL=http://127.0.0.1:8545\nERC8004_REPUTATION_REGISTRY=0xabc\n"), target);
    assert.deepEqual(target, { BASE_RPC_URL: "http://127.0.0.1:8545", ERC8004_REPUTATION_REGISTRY: "0xabc" });
  });

  it("never overrides what the host already set", () => {
    const target: Record<string, string | undefined> = { BASE_RPC_URL: "https://from-the-host.example" };
    loadDotEnv(fileWith("BASE_RPC_URL=http://from-the-file.example\nOTHER=1\n"), target);
    assert.equal(target.BASE_RPC_URL, "https://from-the-host.example");
    assert.equal(target.OTHER, "1");
  });

  it("keeps a blank host value blank, which is how live-check switches a rail off", () => {
    const target: Record<string, string | undefined> = { RACHAX402_PRIVATE_KEY: "" };
    loadDotEnv(fileWith("RACHAX402_PRIVATE_KEY=0xfromfile\n"), target);
    assert.equal(target.RACHAX402_PRIVATE_KEY, "");
  });

  it("prints nothing, because stdout is the MCP protocol channel", () => {
    const log = mock.method(console, "log", () => undefined);
    try {
      loadDotEnv(fileWith("A=1\n"), {});
    } finally {
      log.mock.restore();
    }
    assert.equal(log.mock.callCount(), 0);
  });

  it("does not fail on a missing file", () => {
    const target: Record<string, string | undefined> = {};
    assert.doesNotThrow(() => loadDotEnv(join(dir, "missing.env"), target));
    assert.deepEqual(target, {});
  });
});

describe("load order, with the real files copied into a temp package", () => {
  const FILE_RPC = "http://from-the-env-file.example";
  const FILE_REGISTRY = "0x2222222222222222222222222222222222222222";

  /** Runs `probe` (a module importing load-env and contracts in some order) in a child process and returns what contracts.ts saw. */
  function seenByContracts(probe: string): { RPC_URL: string; IDENTITY_REGISTRY: string } {
    const pkg = mkdtempSync(join(tmpdir(), "antiphon-order-"));
    try {
      mkdirSync(join(pkg, "src", "lib"), { recursive: true });
      for (const file of ["load-env.ts", "lib/env.ts", "lib/contracts.ts"]) copyFileSync(join(src, file), join(pkg, "src", file));
      symlinkSync(resolve(src, "..", "node_modules"), join(pkg, "node_modules"));
      writeFileSync(join(pkg, "package.json"), '{"type":"module"}');
      writeFileSync(join(pkg, ".env"), `BASE_RPC_URL=${FILE_RPC}\nERC8004_IDENTITY_REGISTRY=${FILE_REGISTRY}\n`);
      writeFileSync(join(pkg, "src", "probe.ts"), `${probe}\nconsole.log(JSON.stringify({ RPC_URL, IDENTITY_REGISTRY }));\n`);

      const run = spawnSync(process.execPath, ["--import", "tsx", join(pkg, "src", "probe.ts")], {
        cwd: pkg,
        encoding: "utf8",
        env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
      });
      assert.equal(run.status, 0, run.stderr);
      return JSON.parse(run.stdout);
    } finally {
      rmSync(pkg, { recursive: true, force: true });
    }
  }

  const CONTRACTS = 'import { RPC_URL, IDENTITY_REGISTRY } from "./lib/contracts.js";';

  it("loading .env first puts .env-only values into contracts.ts", () => {
    const seen = seenByContracts(`import "./load-env.js";\n${CONTRACTS}`);
    assert.deepEqual(seen, { RPC_URL: FILE_RPC, IDENTITY_REGISTRY: FILE_REGISTRY });
  });

  it("control: the same modules in the wrong order ignore the file, which is why index.ts imports load-env first", () => {
    const seen = seenByContracts(`${CONTRACTS}\nimport "./load-env.js";`);
    assert.notEqual(seen.RPC_URL, FILE_RPC);
    assert.notEqual(seen.IDENTITY_REGISTRY, FILE_REGISTRY);
  });
});

describe("where .env is read from", () => {
  it("is mcp-server/.env, one level above src and dist", () => {
    assert.equal(PACKAGE_ENV_FILE, resolve(src, "..", ".env"));
  });

  it("is loaded by the first import of index.ts, before contracts.ts reads the environment at import", () => {
    const imports = [...readFileSync(join(src, "index.ts"), "utf8").matchAll(/^import\b[^\n]*$/gm)].map((m) => m[0]);
    assert.equal(imports[0], 'import "./load-env.js";');
  });
});
