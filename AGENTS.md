# Kanban Extended release routine

This clone opts into automatic delivery when the repository-local Git setting
`kanbanExtended.pluginDir` points to its existing installation. In a configured
clone, finish an approved plugin implementation with the release routine below,
unless the user requests review only, a local test, or a different release plan.
Never publish from an unconfigured clone without an explicit request. Do not
publish on ordinary saves, builds, test runs, or documentation-only edits.

1. Inspect Git status and the target plugin ID first. Preserve unrelated edits,
   vault data and local settings. If the release scope is unclear, stop before publishing.
2. Use the requested version, or increment the patch version for fixes and the
   minor version for features. Match package.json, manifest.json and versions.json.
3. Stage only reviewed release files. Check the diff for credentials and private
   paths. Run `npm run release -- "commit message"` from main. This runs checks,
   backs up and installs the three runtime files, commits the staged tree,
   archives conflicting original Kanban tags locally and pushes main and the new
   version tag together. Never push all tags or force-push.
4. Wait for GitHub Actions. Verify main, the tag and the release commit, check
   all three downloadable assets and the published manifest. Report the release
   link and installation status. Do not restart Obsidian automatically.
5. On failure, inspect local and remote state. Resume the failed step only.
   Never replace an existing published tag or create another release just to retry.
