// The gate's dependency scan (SILK-S98-T1): cargo-deny's advisories check of Cargo.lock, the version the gate's
// `cargo install` pins. When it fails and its report lists every finding, it prints Spider's findings line
// (pipeline-config.md § 3.15c), so a landing red only on advisories the base tip has too is not blocked by them.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const CRATES_IO = new Set(['registry+https://github.com/rust-lang/crates.io-index', 'sparse+https://index.crates.io/']);

// A failing diagnostic's finding, `Cargo.lock crates.io/<crate>@<version> <RUSTSEC id>`; null for any other error.
function findingOf(fields) {
  const id = fields.advisory?.id;
  const [name, version, source, ...rest] = (fields.labels?.[0]?.span ?? '').split(' ');
  const ok = /^RUSTSEC-\d{4}-\d{4}$/.test(id) && name && version && CRATES_IO.has(source) && !rest.length;
  return ok ? `Cargo.lock crates.io/${name}@${version} ${id}` : null;
}

const parse = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

// Every finding of `cargo deny --format json check advisories`'s output, sorted; null unless the report is whole: one
// summary counting exactly the errors listed, each an advisory on a crates.io crate, no error logged (a failed
// advisory database fetch, say) and no line cut mid-JSON.
export function findings(output) {
  const items = output.split(/\r?\n/).filter((l) => l.startsWith('{')).map(parse);
  const summaries = items.filter((d) => d?.type === 'summary');
  const errors = items.filter((d) => d?.type === 'diagnostic' && d.fields?.severity === 'error');
  const logged = items.some((d) => d?.type === 'log' && d.fields?.level === 'ERROR');
  const found = errors.map((d) => findingOf(d.fields));
  const whole = !items.includes(undefined) && !logged && summaries.length === 1 && found.length > 0 && !found.includes(null);
  return whole && summaries[0].fields?.advisories?.errors === found.length ? [...new Set(found)].sort() : null;
}

export function findingsLine(output) {
  const list = findings(output);
  return list && `dependency-scan: findings: ${JSON.stringify(list)}`;
}

function scan() {
  const run = spawnSync('cargo', ['deny', '--locked', '--format', 'json', 'check', 'advisories'], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (run.error) {
    console.error(`dependency-scan: could not run cargo deny: ${run.error.message}`);
    return 1;
  }
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  if (run.status === 0) return 0;
  const line = findingsLine(run.stderr);
  if (line) console.log(line);
  return run.status ?? 1;
}

// import.meta.filename is the real path; argv[1] may reach it through a junction.
if (process.argv[1] && fs.existsSync(process.argv[1]) && !path.relative(fs.realpathSync(process.argv[1]), import.meta.filename)) {
  process.exitCode = scan();
}
