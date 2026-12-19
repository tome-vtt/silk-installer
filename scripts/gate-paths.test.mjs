// Which silk.yml gate entries a changed path selects (SILK-S86-T1), so a nested source still runs the checks and
// docs/ (SILK-S64-T2), prototypes/ (SILK-S97-T1) and root Markdown (SILK-S99-T1) run none.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { posix } from "node:path";

// Mirrors covers() and globMatches() in Spider's plugin/scripts/gate/gate-entry.mjs, which this repository does
// not vendor: wildcards match dot names too (SPIDER-S7149-T1), by matching again with every dot swapped out.
// ponytail: swaps every dot, as Spider does for globs without bracket classes; silk.yml's gate uses none.
const DOT = "⸮"; // Spider's DOT_STAND_IN
const globMatches = (p, g) => posix.matchesGlob(p, g) || posix.matchesGlob(p.replaceAll(".", DOT), g.replaceAll(".", DOT));
const covers = (entry, p) => {
  if (!entry.paths?.length) return true;
  const excluded = entry.paths.some((g) => g.startsWith("!") && globMatches(p, g.slice(1)));
  return !excluded && entry.paths.some((g) => !g.startsWith("!") && globMatches(p, g));
};

const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, "$2");

// ponytail: reads only the shapes silk.yml's gate uses (`- name:`, inline or block `paths:`); a YAML parser if it grows.
function gateEntries(yml) {
  const gate = yml.split(/^gate:\r?\n/m)[1].split(/^\S/m)[0];
  const entries = [];
  let block = null;
  for (const line of gate.split(/\r?\n/)) {
    const name = line.match(/^ {2}- name: (.+)$/);
    const inline = line.match(/^ {4}paths: \[(.*)\]$/);
    const item = line.match(/^ {6}- (.+)$/);
    if (name) entries.push({ name: name[1].trim(), paths: [] });
    else if (inline) entries.at(-1).paths.push(...inline[1].split(",").map(unquote));
    else if (/^ {4}paths:\s*$/.test(line)) block = entries.at(-1).paths;
    else if (item && block) block.push(unquote(item[1]));
    else block = null;
  }
  return entries;
}

const entries = gateEntries(readFileSync(new URL("../silk.yml", import.meta.url), "utf8"));
const selects = (p) => entries.filter((e) => covers(e, p)).map((e) => e.name);

test("every gate entry is read, each with its paths", () => {
  assert.deepEqual(entries.map((e) => e.name), ["tests", "fmt", "complexity", "clippy", "cognitive", "deny", "dependencies", "workflows"]);
  assert.ok(entries.every((e) => e.paths.length > 0));
});

// Spider's wildcards match dot names (SPIDER-S7149-T1), so the tests entry's `**` covers .github/ too.
test("a workflow or dependabot.yml selects tests and workflows; the lint script also complexity and cognitive", () => {
  assert.deepEqual(selects(".github/workflows/ci.yml"), ["tests", "workflows"]);
  assert.deepEqual(selects(".github/dependabot.yml"), ["tests", "workflows"]);
  assert.deepEqual(selects("scripts/workflow-lint.mjs"), ["tests", "complexity", "cognitive", "workflows"]);
  assert.deepEqual(selects("scripts/workflow-lint/tools.json"), ["tests", "complexity", "cognitive", "workflows"]);
});

test("a dot folder anywhere is matched like any other", () => {
  assert.deepEqual(selects(".claude/settings.json"), ["tests"]);
  assert.deepEqual(selects("stub/.x/a.rs"), ["tests", "fmt", "complexity", "clippy", "cognitive"]);
  assert.deepEqual(selects("docs/.a/b.rs"), []);
  assert.deepEqual(selects("prototypes/.x/y.rs"), []);
});

test("a nested Rust source selects tests, fmt, complexity, clippy and cognitive", () => {
  assert.deepEqual(selects("stub/src/install.rs"), ["tests", "fmt", "complexity", "clippy", "cognitive"]);
});

test("a crate's Cargo.toml selects tests, complexity, clippy, deny and dependencies", () => {
  assert.deepEqual(selects("compiler/Cargo.toml"), ["tests", "complexity", "clippy", "deny", "dependencies"]);
});

test("the root config files keep their entries", () => {
  assert.deepEqual(selects("Cargo.toml"), ["tests", "complexity", "clippy", "deny", "dependencies"]);
  assert.deepEqual(selects("Cargo.lock"), ["tests", "clippy", "deny", "dependencies"]);
  assert.deepEqual(selects("rustfmt.toml"), ["tests", "fmt"]);
  assert.deepEqual(selects("clippy.toml"), ["tests", "complexity", "clippy"]);
  assert.deepEqual(selects("deny.toml"), ["tests", "deny", "dependencies"]);
  assert.deepEqual(selects("complexity-baseline.json"), ["tests", "complexity"]);
  assert.deepEqual(selects("cognitive-baseline.json"), ["tests", "cognitive"]);
});

// Its parsing tests ride along in api.test.mjs; the scan itself runs on the lockfile, manifests and deny.toml.
test("a script selects tests, complexity and cognitive; the dependency scan script not dependencies", () => {
  assert.deepEqual(selects("scripts/dependency-scan.mjs"), ["tests", "complexity", "cognitive"]);
  assert.deepEqual(selects("scripts/complexity.mjs"), ["tests", "complexity", "cognitive"]);
});

test("docs/ selects no entry", () => {
  assert.deepEqual(selects("docs/x.rs"), []);
  assert.deepEqual(selects("docs/a/Cargo.toml"), []);
  assert.deepEqual(selects("docs/a/b.rs"), []);
});

// Throwaway prototypes get docs/'s checks (SILK-S97-T1).
test("prototypes/ selects no entry", () => {
  assert.deepEqual(selects("prototypes/appended-payload/src/main.rs"), []);
  assert.deepEqual(selects("prototypes/appended-payload/Cargo.toml"), []);
  assert.deepEqual(selects("prototypes/x/Cargo.lock"), []);
  assert.deepEqual(selects("prototypes/x/scripts/a.mjs"), []);
});

// Root Markdown gets docs/'s checks (SILK-S99-T1); a change's entries are the union of its paths'.
test("root Markdown selects no entry, nested Markdown still selects tests", () => {
  assert.deepEqual(selects("README.md"), []);
  assert.deepEqual(selects("AGENTS.md"), []);
  assert.deepEqual(selects("archive/x.md"), ["tests"]);
  assert.deepEqual(selects("stub/ui/notes.md"), ["tests"]);
});
