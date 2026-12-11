# The release workflow's last step (SILK-S111-T1): `pwsh scripts/release-create.ps1 <tag>`, from the checkout's root
# once dist/ holds the assets, publishes them as the tag's GitHub release. Its notes are docs/releases/<tag>.md when
# the tagged commit has one, else GitHub's generated notes.
param([Parameter(Mandatory)][string]$Tag)

$notes = "docs/releases/$Tag.md"
# @(...) keeps $from an array: a lone string would splat into gh one character at a time.
$from = @(if (Test-Path -LiteralPath $notes) { '--notes-file', $notes } else { '--generate-notes' })
gh release create $Tag dist/silk.exe dist/silk-stub.exe dist/SHA256SUMS --verify-tag @from --title $Tag
exit $LASTEXITCODE
