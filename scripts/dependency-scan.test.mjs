// dependency-scan.mjs's reading of `cargo deny --format json check advisories` (SILK-S98-T1): the findings line
// Spider compares with the base tip's, printed only when the report lists every finding.
import test from "node:test";
import assert from "node:assert/strict";
import { findings, findingsLine } from "./dependency-scan.mjs";

const CRATES_IO = "registry+https://github.com/rust-lang/crates.io-index";

// One diagnostic line as cargo-deny 0.20.2 prints it, trimmed to the fields the script reads and a few beside them.
const vulnerable = (name, version, id, source = CRATES_IO) =>
  JSON.stringify({
    fields: {
      advisory: { id, package: name, title: "a title", collection: "crates" },
      code: "vulnerability",
      graphs: [{ Krate: { name, version }, parents: [] }],
      labels: [{ column: 1, line: 20, message: "security vulnerability detected", span: `${name} ${version} ${source}` }],
      message: "a message",
      severity: "error",
    },
    type: "diagnostic",
  });
const yanked = JSON.stringify({
  fields: {
    code: "yanked",
    graphs: [{ Krate: { name: "serde", version: "1.0.229" } }],
    labels: [{ span: `serde 1.0.229 ${CRATES_IO}` }],
    message: "detected yanked crate",
    severity: "warning",
  },
  type: "diagnostic",
});
const summary = (errors) =>
  JSON.stringify({ fields: { advisories: { errors, helps: 0, notes: 0, warnings: 1 } }, type: "summary" });
const report = (...lines) => lines.join("\n") + "\n";

test("lists every advisory of a complete report, sorted, each once", () => {
  const out = report(
    vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"),
    vulnerable("serde_json", "1.0.154", "RUSTSEC-2026-0650"),
    vulnerable("cookie", "0.18.2", "RUSTSEC-2026-0594"),
    yanked,
    summary(3),
  );
  assert.deepEqual(findings(out), [
    "Cargo.lock crates.io/cookie@0.18.2 RUSTSEC-2026-0594",
    "Cargo.lock crates.io/serde_json@1.0.154 RUSTSEC-2026-0650",
    "Cargo.lock crates.io/url@2.5.8 RUSTSEC-2026-0592",
  ]);
});

test("the line is the JSON array behind Spider's prefix", () => {
  const out = report(vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"), summary(1));
  assert.equal(findingsLine(out), 'dependency-scan: findings: ["Cargo.lock crates.io/url@2.5.8 RUSTSEC-2026-0592"]');
});

test("reads a Windows report's CRLF line ends", () => {
  const out = [vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"), summary(1)].join("\r\n");
  assert.deepEqual(findings(out), ["Cargo.lock crates.io/url@2.5.8 RUSTSEC-2026-0592"]);
});

test("one advisory in two versions of a crate is two findings", () => {
  const out = report(
    vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"),
    vulnerable("url", "1.7.2", "RUSTSEC-2026-0592"),
    summary(2),
  );
  assert.deepEqual(findings(out), [
    "Cargo.lock crates.io/url@1.7.2 RUSTSEC-2026-0592",
    "Cargo.lock crates.io/url@2.5.8 RUSTSEC-2026-0592",
  ]);
});

test("accepts crates.io's sparse index as its source", () => {
  const out = report(vulnerable("url", "2.5.8", "RUSTSEC-2026-0592", "sparse+https://index.crates.io/"), summary(1));
  assert.deepEqual(findings(out), ["Cargo.lock crates.io/url@2.5.8 RUSTSEC-2026-0592"]);
});

test("no line for a report with no errors", () => {
  assert.equal(findings(report(yanked, summary(0))), null);
});

test("no line without the summary: the report was cut short", () => {
  assert.equal(findings(report(vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"))), null);
});

test("no line when the summary counts more errors than the report lists", () => {
  assert.equal(findings(report(vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"), summary(2))), null);
});

test("no line for a scanner error, which prints no report", () => {
  const out = "error: could not execute process `cargo-deny.exe deny` (never executed)\n\nCaused by:\n  Access is denied. (os error 5)\n";
  assert.equal(findings(out), null);
  assert.equal(findings(""), null);
});

// The summary's count matches the whole lines alone, so only the cut line itself can stop the list.
test("no line when a line of the report is cut mid-JSON", () => {
  const cut = vulnerable("cookie", "0.18.2", "RUSTSEC-2026-0594").slice(0, 80);
  assert.equal(findings(report(vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"), cut, summary(1))), null);
});

test("no line when cargo-deny logs an error, such as a failed advisory database fetch", () => {
  const log = JSON.stringify({ type: "log", fields: { timestamp: "t", level: "ERROR", message: "failed to fetch" } });
  const warn = log.replace('"ERROR"', '"WARN"');
  const one = vulnerable("url", "2.5.8", "RUSTSEC-2026-0592");
  assert.equal(findings(report(log, one, summary(1))), null);
  assert.deepEqual(findings(report(warn, one, summary(1))), ["Cargo.lock crates.io/url@2.5.8 RUSTSEC-2026-0592"]);
});

test("no line when an advisory's crate span has more than name, version and source", () => {
  const odd = vulnerable("url", "2.5.8", "RUSTSEC-2026-0592", `${CRATES_IO} extra`);
  assert.equal(findings(report(odd, summary(1))), null);
});

test("no line when an error is no advisory, such as a yanked crate denied", () => {
  const denied = yanked.replace('"warning"', '"error"');
  assert.equal(findings(report(vulnerable("url", "2.5.8", "RUSTSEC-2026-0592"), denied, summary(2))), null);
});

test("no line when an advisory's crate comes from outside crates.io", () => {
  const git = vulnerable("url", "2.5.8", "RUSTSEC-2026-0592", "git+https://github.com/servo/rust-url?rev=abc#abc");
  assert.equal(findings(report(git, summary(1))), null);
});

test("no line when an advisory has no RUSTSEC id", () => {
  assert.equal(findings(report(vulnerable("url", "2.5.8", "GHSA-hrj5-67jp-wqp9"), summary(1))), null);
});

test("no line for two summaries, two reports run together", () => {
  const one = vulnerable("url", "2.5.8", "RUSTSEC-2026-0592");
  assert.equal(findings(report(one, summary(1), summary(1))), null);
});
