// The release workflow's version stamp (SILK-S109-T1): `node scripts/release-version.mjs <tag>` sets every workspace
// crate's version, their own Cargo.lock entries and the stub's tauri.conf.json (its Windows product version) from a
// v1.2.3 tag, so the tag alone sets what ships. No third-party Cargo.lock entry moves, so `--locked` still holds.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const TAURI_CONF = 'stub/tauri.conf.json';

// The workspace members' folders, from the root Cargo.toml's `members = [...]`.
function members(cargoToml) {
  const list = /^members = \[([^\]]*)\]/m.exec(cargoToml)?.[1].match(/"[^"]+"/g)?.map((m) => m.slice(1, -1));
  if (!list?.length) throw new Error('Cargo.toml: no workspace members');
  return list;
}

// `text` with the first match of `pattern` replaced by `line`; a missed version would ship the old one, so it throws.
function setLine(text, pattern, line, error) {
  if (!pattern.test(text)) throw new Error(error);
  return text.replace(pattern, line);
}

// A member's Cargo.toml: its [package] name, and its text with the [package] version set.
function stampManifest(text, version, path) {
  const start = text.search(/^\[package\]\r?$/m);
  if (start < 0) throw new Error(`${path}: no [package]`);
  const next = text.slice(start + 1).search(/^\[/m);
  const end = next < 0 ? text.length : start + 1 + next;
  const section = text.slice(start, end);
  const name = /^name = "([^"]+)"/m.exec(section)?.[1];
  if (!name) throw new Error(`${path}: no [package] name`);
  const stamped = setLine(section, /^version = "[^"]*"/m, `version = "${version}"`, `${path}: no version to set`);
  return { name, text: text.slice(0, start) + stamped + text.slice(end) };
}

// `files` maps each path the stamp reads (Cargo.toml, each member's Cargo.toml, Cargo.lock and stub/tauri.conf.json)
// to its text; returns the same map with the tag's version set.
export function stampVersion(tag, files) {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(tag ?? '')?.[1];
  if (!version) throw new Error(`tag must be v and three dotted numbers like v1.2.3, got ${JSON.stringify(tag)}`);
  const out = { ...files };
  for (const member of members(files['Cargo.toml'])) {
    const path = `${member}/Cargo.toml`;
    const { name, text } = stampManifest(files[path], version, path);
    out[path] = text;
    const entry = new RegExp(`^(name = "${name}"\\r?\\n)version = "[^"]*"`, 'm');
    out['Cargo.lock'] = setLine(out['Cargo.lock'], entry, `$1version = "${version}"`, `Cargo.lock: no version to set for ${name}`);
  }
  out[TAURI_CONF] = setLine(files[TAURI_CONF], /^( {2}"version": )"[^"]*"/m, `$1"${version}"`, `${TAURI_CONF}: no version to set`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = ['Cargo.toml', 'Cargo.lock', TAURI_CONF];
  paths.push(...members(fs.readFileSync('Cargo.toml', 'utf8')).map((m) => `${m}/Cargo.toml`));
  const before = Object.fromEntries(paths.map((p) => [p, fs.readFileSync(p, 'utf8')]));
  const after = stampVersion(process.argv[2], before);
  for (const path of paths) if (after[path] !== before[path]) fs.writeFileSync(path, after[path]);
  console.log(`release-version: set ${process.argv[2].slice(1)} in ${paths.filter((p) => p !== 'Cargo.toml').join(', ')}`);
}
