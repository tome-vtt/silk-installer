# AGENTS.md

Instructions for coding agents in this repository, Spider's stage jobs included. It is the only copy:
there is no `CLAUDE.md` beside it, because Claude Code loads a root `AGENTS.md` only when no
`CLAUDE.md` exists at or above the working directory.

## Tests

- Every test is my responsibility.
- A single failing test is akin to project failure.
- The only thing worse than project failure is a reduction in test coverage.

## What this is

Silk Installer builds themeable Windows installers from a folder, a TOML config and an HTML/CSS theme.
[docs/spec.md](docs/spec.md) is the design; [README.md](README.md) says how to use it.
[docs/theme-api.md](docs/theme-api.md) is the contract between a theme and the installer.

A Cargo workspace (Rust edition 2024), three crates:

- `archive/` (`silk-archive`): the config and the payload archive. Compiles anywhere, but its path
  checks follow Windows path rules, so its tests pass only on Windows.
- `compiler/` (`silk-compiler`, binary `silk.exe`): `silk build`, which packs a config, payload and
  theme onto the stub.
- `stub/` (`silk-stub`): the Tauri 2 installer runtime every built installer is. Calls Win32 through
  `windows-sys` and needs the WebView2 runtime.

`prototypes/` holds throwaway experiments, outside the workspace.

## Build and test

Windows, in PowerShell, from the repository root. Run tests through the plugin's `tests` lock
(`lock.ps1 run tests -Command …`); Spider jobs use the inherited `$env:SPIDER_LOCK` shown here,
and hand-driven sessions use the installed plugin's `scripts/lock.ps1` path instead:

```powershell
& $env:SPIDER_LOCK run tests -Command 'cargo test --workspace --locked'
& $env:SPIDER_LOCK run tests -Command 'node --test scripts/api.test.mjs'
cargo build --release --locked
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings -A clippy::cognitive_complexity
```

`docs/` and the root Markdown files (`README.md`, this file) are guidance for people, and
`prototypes/` holds throwaway experiments, so no test, lint or CI check covers them (Bart's rule): a
doc or a prototype can never break the build. Keep any new check off `docs/**`, `prototypes/**` and
root `*.md`.

Formatting follows [`rustfmt.toml`](rustfmt.toml) (`max_width = 120`, `use_small_heuristics =
"Max"`, which keeps the code's one-line structs and calls); run `cargo fmt --all` before committing.

Clippy runs over every target with warnings denied, in CI and the gate; `cognitive_complexity` alone
is allowed there, since the complexity check below owns it and its baseline. Beyond clippy's
defaults, `Cargo.toml`'s `[workspace.lints.clippy]` sets five individual lints:

- `undocumented_unsafe_blocks`, denied: the stub runs elevated and calls Win32 directly, so every
  `unsafe` block carries a `// SAFETY:` comment saying what makes it sound (handle validity, buffer
  sizes, lifetimes).
- `cognitive_complexity`, warned, and `excessive_nesting`, denied: the caps and checks are below.
- `cast_possible_truncation` and `cast_sign_loss`, warned (fatal under `-D warnings`), for archive
  offsets and Win32 sizes: convert with
  `try_from`, or, only where the range is provably safe, `#[allow]` the one statement with a
  `reason`.

`.github/workflows/ci.yml` has three jobs: `windows` runs workspace tests, fmt, clippy, the API and
workflow-lint tests, and the complexity and cognitive checks with their tests; `deny` runs
cargo-deny; `workflows` runs actionlint (with shellcheck) and zizmor over the workflows and
`dependabot.yml`. The gate's workflows entry runs `node scripts/workflow-lint.mjs`, with its test
`node --test scripts/workflow-lint.test.mjs`.
Dependabot (`.github/dependabot.yml`) is set to weekly grouped updates into `development`, but with
`open-pull-requests-limit: 0` it opens only security-update pull requests; Spider's weekly catch-up
ticket moves the version pins.

Every installer redistributes the dependency tree, so [`deny.toml`](deny.toml) checks its advisories
and licences with cargo-deny, pinned to the same version in CI and the gate (`cargo install
cargo-deny --version 0.22.3 --locked`). Its licence list is permissive only: a copyleft
licence goes to Bart, and only he allows one, crate by crate (MPL-2.0 so far).

CI runs `cargo deny --locked check` whole; the gate splits it in two. Its `deny` entry runs `cargo
deny --locked check bans licenses sources`, and its `dependencies` entry runs the advisories alone,
last, through `node scripts/dependency-scan.mjs`. When that scan fails and its report lists every
finding, the script prints Spider's `dependency-scan: findings: [...]` line, so a landing red only
on advisories the base tip has too is not blocked by them. Its parsing tests
(`scripts/dependency-scan.test.mjs`) run through `node --test scripts/api.test.mjs`. The pinned
cargo-deny version moves in all three places together.

## Function complexity and nesting

Every non-test function is capped by clippy's `cognitive_complexity` lint at 4 (`clippy.toml`),
which flags about the same share of this code as the cyclomatic cap of 12 that Spider and Tome VTT
use: clippy counts mostly `if`s and loops, not `match` arms, `&&` or `?`, so its numbers run far
lower. Tests are not linted: clippy counts every `assert!` as a branch.

Nesting is capped by clippy's `excessive_nesting` lint at 5 (`clippy.toml`), denied workspace-wide,
so clippy itself fails on a block nested deeper. Clippy counts every braced
block, the function body, an enclosing `impl`, closures and inline `if`s included, so 5 is roughly
ESLint `max-depth` 4, the cap Spider and Tome VTT are adding. Nothing was over it when it came in, so it
has no baseline. Get under it with guard clauses and early returns (`let ... else`, `?`), `continue`
in loops, and small named functions for an inner loop's or closure's body.

[`complexity-baseline.json`](complexity-baseline.json) holds the functions over the complexity cap
when it came in, and **it never grows**. `node scripts/complexity.mjs` (the gate runs it, with its
test `node --test scripts/complexity.test.mjs`) fails on a new function over the cap or an entry
that rose, and on an entry left as it was after its function was fixed (delete it) or simplified
(lower it), on any block nested past the nesting cap, or on any `#[allow]` or `#[expect]` of either
lint, their groups or `warnings` (comments and `warn`/`deny` attributes pass). Get under a cap by
splitting the function or flattening it with guard clauses and helpers, never by silencing either
lint, raising a cap or raising an entry.

Cognitive complexity proper, Sonar's algorithm with its nesting increment that Spider and Tome VTT
cap at 15, is capped at 15 here too. Clippy's lint is not that algorithm, so Mozilla's
rust-code-analysis measures it: `rust-code-analysis-cli`, pinned to 0.0.25 (`cargo install
rust-code-analysis-cli --version 0.0.25 --locked`, which the gate runs itself). A closure counts
toward the function around it; tests, the trailing `#[cfg(test)]` module, are not measured.
[`cognitive-baseline.json`](cognitive-baseline.json) holds the 2 functions over 15 when it came in,
under the same shrink-only rules, checked by `node scripts/cognitive.mjs` (the gate runs it, with
its test `node --test scripts/cognitive.test.mjs`).

The after-edit hook in `.claude/settings.json` runs both checks and warns, never blocks: complexity
on the edited crate (and nesting in its workspace dependencies), cognitive on the edited file.
It warns when an edit adds or raises a baseline entry, or when a block exceeds the nesting cap.

## How work happens

Spider drives this repository as a Claude Code plugin: the only Spider-specific file here is
[`silk.yml`](silk.yml), which names the tracker (Spider's own, prefix `SILK`), the branches, the
gate and the stages. Every stage needs a Windows node with Rust.

Spider's plugin `README.md` covers agent identities, the shared lock and the stage skills.

- **Branches**: work branches are `spider/<ticket-id-lowercased>`, off `development`. `development` is
  the integration branch; `main` moves only by a pull request from `development` that Bart merges.
  Spider reads `silk.yml` from `main`.

## Hand-driven sessions only

Spider stage jobs skip this section; they have no tracker tools and make no tracker writes.

Install the Spider plugin once, at user scope:

```powershell
claude plugin marketplace add tome-vtt/Spider
claude plugin install spider@spider
```

- **Tickets** live on Spider's own tracker, which the control plane serves: Bart works them on the
  Loom's Tickets page, and hand-driven sessions use the plugin's tracker tools (`mcp__plugin_spider_tracker__*`,
  repository `silk-installer`), never the Linear MCP. Imported tickets keep their `SILK-<n>` ids; new
  ones are `SILK-S<n>-T<m>`.
- **Control plane commands**: run `spider --help` to see them; `spider <command> --help` describes
  one, and `status`, `jobs` and the other read commands take `--json`.
- **Tickets land in Backlog.** Ready is Spider's dispatch queue; only a ticket Bart names goes there.
- **Releases**: Orb makes a `v*` tag only after Bart approves its tag proposal. No other agent makes a tag.
  `.github/workflows/release.yml` builds the release from the tag.
- **Write in Simplified Technical English (ASD-STE100); expand only when asked.** Start each reply
  with 🟣 so it stands out. Give the outcome and the action that Bart must do. Give file paths,
  reasoning, alternatives and step lists only when Bart asks; then give them in full. An
  instruction has a maximum of 20 words. A description has a maximum of 25 words. Use the active
  voice and simple tenses. Use one word for one meaning. Write an instruction as a command, with
  the condition first. Keep "the" and "a". Technical names are permitted.
