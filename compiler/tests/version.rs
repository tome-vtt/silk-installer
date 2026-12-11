// `silk --version` prints the version this silk.exe was built as: the crate's, which the release workflow sets from
// the tag (scripts/release-version.mjs, SILK-S109-T1).
use std::process::Command;

#[test]
fn version_prints_the_crate_version() {
    let manifest = include_str!("../Cargo.toml");
    let version = manifest.lines().find_map(|l| l.strip_prefix("version = \"")).unwrap().trim_end_matches('"');
    let out = Command::new(env!("CARGO_BIN_EXE_silk")).arg("--version").output().unwrap();
    assert!(out.status.success(), "{out:?}");
    assert_eq!(String::from_utf8(out.stdout).unwrap(), format!("silk {version}\n"));
}
