// release-create.ps1, the release workflow's last step (SILK-S111-T1): run in pwsh the way a GitHub Actions pwsh
// step runs it, with a fake gh on PATH that records the arguments it was given.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./release-create.ps1", import.meta.url));

// The step as Actions wraps a pwsh `run:` (`./scripts/release-create.ps1 $env:GITHUB_REF_NAME`), in a checkout that
// has docs/releases/<tag>.md when `withNotes`, with a fake gh that exits `ghExit`. Returns the run and gh's arguments.
function runStep(tag, { withNotes = false, ghExit = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "silk-release-create-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const record = "require('fs').writeFileSync(process.env.GH_ARGS, JSON.stringify(process.argv.slice(2))); process.exit(+process.env.GH_EXIT)";
    writeFileSync(join(bin, "record.js"), record);
    writeFileSync(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0record.js" %*\r\n`);
    const work = join(dir, "work");
    mkdirSync(join(work, "docs", "releases"), { recursive: true });
    if (withNotes) writeFileSync(join(work, "docs", "releases", `${tag}.md`), "notes\n");
    const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, GH_ARGS: join(dir, "args.json"), GH_EXIT: String(ghExit), GITHUB_REF_NAME: tag };
    const step = `$ErrorActionPreference = 'stop'\n& '${script}' $env:GITHUB_REF_NAME\nif ((Test-Path -LiteralPath variable:\\LASTEXITCODE)) { exit $LASTEXITCODE }`;
    const run = spawnSync("pwsh", ["-NoProfile", "-Command", step], { cwd: work, env, encoding: "utf8" });
    return { status: run.status, output: run.stderr + run.stdout, args: JSON.parse(readFileSync(env.GH_ARGS, "utf8")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ASSETS = ["dist/silk.exe", "dist/silk-stub.exe", "dist/SHA256SUMS"];

test("with no release notes for the tag, gh gets --generate-notes as one argument", () => {
  const { status, output, args } = runStep("v1.2.3");
  assert.equal(status, 0, output);
  assert.deepEqual(args, ["release", "create", "v1.2.3", ...ASSETS, "--verify-tag", "--generate-notes", "--title", "v1.2.3"]);
});

test("with docs/releases/<tag>.md, gh gets it as the notes file", () => {
  const { status, output, args } = runStep("v1.2.3", { withNotes: true });
  assert.equal(status, 0, output);
  assert.deepEqual(args, ["release", "create", "v1.2.3", ...ASSETS, "--verify-tag", "--notes-file", "docs/releases/v1.2.3.md", "--title", "v1.2.3"]);
});

test("when gh fails, the step fails with its exit code", () => {
  assert.equal(runStep("v1.2.3", { ghExit: 3 }).status, 3);
});
