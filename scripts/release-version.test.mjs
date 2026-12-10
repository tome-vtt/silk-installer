// release-version.mjs, which the release workflow runs before its build so the tag alone sets the shipped version
// (SILK-S109-T1): every workspace crate, their Cargo.lock entries and the stub's tauri.conf.json, nothing else.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stampVersion } from "./release-version.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const FILES = ["Cargo.toml", "archive/Cargo.toml", "compiler/Cargo.toml", "stub/Cargo.toml", "Cargo.lock", "stub/tauri.conf.json"];
const repo = () => Object.fromEntries(FILES.map((f) => [f, read(f)]));

// The lines that differ between two texts of the same length in lines, as [before, after] pairs.
function changedLines(before, after) {
  const [a, b] = [before.split("\n"), after.split("\n")];
  assert.equal(a.length, b.length);
  return a.flatMap((line, i) => (line === b[i] ? [] : [[line, b[i]]]));
}

test("a tag sets each workspace crate's version, its Cargo.lock entry and the stub's product version", () => {
  const before = repo();
  const after = stampVersion("v9.10.11", before);
  for (const crate of ["archive", "compiler", "stub"]) {
    const changed = changedLines(before[`${crate}/Cargo.toml`], after[`${crate}/Cargo.toml`]);
    assert.equal(changed.length, 1, crate);
    assert.match(changed[0][1], /^version = "9\.10\.11"\r?$/);
  }
  const lock = changedLines(before["Cargo.lock"], after["Cargo.lock"]);
  assert.equal(lock.length, 3);
  for (const [, line] of lock) assert.match(line, /^version = "9\.10\.11"\r?$/);
  for (const name of ["silk-archive", "silk-compiler", "silk-stub"]) {
    assert.match(after["Cargo.lock"], new RegExp(`name = "${name}"\\r?\\nversion = "9\\.10\\.11"`));
  }
  assert.equal(JSON.parse(after["stub/tauri.conf.json"]).version, "9.10.11");
  assert.equal(changedLines(before["stub/tauri.conf.json"], after["stub/tauri.conf.json"]).length, 1);
  assert.equal(after["Cargo.toml"], before["Cargo.toml"]);
});

test("no third-party crate in Cargo.lock moves, even one sharing the workspace's version", () => {
  const lock = [
    "[[package]]",
    'name = "serde"',
    'version = "0.2.4"',
    "",
    "[[package]]",
    'name = "silk-archive"',
    'version = "0.2.4"',
    'dependencies = [\n "serde",\n]',
    "",
  ].join("\r\n");
  const files = { ...repo(), "Cargo.toml": '[workspace]\nmembers = ["archive"]\n', "Cargo.lock": lock };
  const after = stampVersion("v1.0.0", files)["Cargo.lock"];
  assert.deepEqual(changedLines(lock, after), [['version = "0.2.4"\r', 'version = "1.0.0"\r']]);
  assert.match(after, /name = "serde"\r\nversion = "0\.2\.4"/);
});

test("a crate already at the tag's version is left as it is", () => {
  const files = repo();
  const version = JSON.parse(files["stub/tauri.conf.json"]).version;
  assert.deepEqual(stampVersion(`v${version}`, files), files);
});

test("refuses a tag that is not v and three dotted numbers, as Cargo and the stub's Windows version need", () => {
  for (const tag of ["0.3.0", "v0.3", "v0.3.0.1", "v0.3.0-rc.1", "v0.3.0+build", "v0.3.x", "", undefined]) {
    assert.throws(() => stampVersion(tag, repo()), /tag must be v and three dotted numbers like v1\.2\.3/, String(tag));
  }
});

test("refuses files it cannot find the version in, rather than shipping the old one", () => {
  const files = repo();
  assert.throws(
    () => stampVersion("v1.0.0", { ...files, "stub/Cargo.toml": files["stub/Cargo.toml"].replace(/^version = .*$/m, "") }),
    /stub\/Cargo\.toml: no version to set/,
  );
  assert.throws(
    () => stampVersion("v1.0.0", { ...files, "Cargo.lock": files["Cargo.lock"].replace('name = "silk-stub"', 'name = "other"') }),
    /Cargo\.lock: no version to set for silk-stub/,
  );
  assert.throws(
    () => stampVersion("v1.0.0", { ...files, "stub/tauri.conf.json": "{}" }),
    /stub\/tauri\.conf\.json: no version to set/,
  );
});
