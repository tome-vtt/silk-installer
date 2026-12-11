// release-create.ps1, the release workflow's last step (SILK-S111-T1): run in pwsh as the workflow runs it, with a
// fake gh on PATH that records the arguments it was given.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./release-create.ps1", import.meta.url));

// The arguments gh received when release-create.ps1 ran for `tag` in a checkout holding `files`.
function ghArgs(tag, files) {
  const dir = mkdtempSync(join(tmpdir(), "silk-release-create-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "record.js"), "require('fs').writeFileSync(process.env.GH_ARGS, JSON.stringify(process.argv.slice(2)))");
    writeFileSync(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0record.js" %*\r\n`);
    const work = join(dir, "work");
    mkdirSync(work);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(work, path, ".."), { recursive: true });
      writeFileSync(join(work, path), text);
    }
    const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, GH_ARGS: join(dir, "args.json") };
    const run = spawnSync("pwsh", ["-NoProfile", "-File", script, tag], { cwd: work, env, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    return JSON.parse(readFileSync(env.GH_ARGS, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ASSETS = ["dist/silk.exe", "dist/silk-stub.exe", "dist/SHA256SUMS"];

test("with no release notes for the tag, gh gets --generate-notes as one argument", () => {
  assert.deepEqual(ghArgs("v1.2.3", {}), ["release", "create", "v1.2.3", ...ASSETS, "--verify-tag", "--generate-notes", "--title", "v1.2.3"]);
});

test("with docs/releases/<tag>.md, gh gets it as the notes file", () => {
  const args = ghArgs("v1.2.3", { "docs/releases/v1.2.3.md": "notes\n" });
  assert.deepEqual(args, ["release", "create", "v1.2.3", ...ASSETS, "--verify-tag", "--notes-file", "docs/releases/v1.2.3.md", "--title", "v1.2.3"]);
});
