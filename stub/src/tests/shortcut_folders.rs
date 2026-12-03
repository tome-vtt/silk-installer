// A profile can have no Start menu or desktop folder on disk yet (a fresh or service-made profile): the
// writer creates the folder, and the lookups that only check or delete find its path all the same.

use super::*;
use std::path::Path;

#[test]
fn shortcuts_are_written_into_a_missing_folder_and_looked_up_without_one() {
    let create = shortcut_script("A", Some((Path::new(r"C:\A\a.exe"), Path::new(r"C:\A"))), &["Desktop"], None);
    assert!(create.contains("GetFolderPath($f, 'Create')"), "{create}");
    let remove = shortcut_script("A", None, &["Desktop"], None);
    assert!(remove.contains("GetFolderPath($f, 'DoNotVerify')"), "{remove}");
    let mut config = silk_archive::config::parse(
        "product = \"A\"\nversion = \"1.0\"\npublisher = \"P\"\nscope = \"user\"\nmain_exe = 'a.exe'\npayload = \"p\"\n",
    )
    .unwrap();
    config.shortcuts.desktop = true;
    let snapshot = registration_snapshot_script(&config);
    assert!(snapshot.contains("GetFolderPath($f, 'DoNotVerify')"), "{snapshot}");
}
