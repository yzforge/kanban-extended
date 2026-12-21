# Kanban Extended release routine

This clone opts into automatic delivery when the repository-local Git setting
`kanbanExtended.pluginDir` points to its existing installation. In a configured
clone, finish an approved plugin implementation with the release routine below,
unless the user requests review only, a local test, or a different release plan.
Never publish from an unconfigured clone without an explicit request. Do not
publish on ordinary saves, builds, test runs, or documentation-only edits.

1. Inspect Git status and the target plugin ID first. Preserve unrelated edits,
   vault data and local settings. If the release scope is unclear, stop before publishing.
2. Use the requested version or increment patch for fixes and minor for features.
   Run `npm run bump -- X.Y.Z` to update package.json, package-lock.json, manifest.json
   and versions.json. Never regenerate the lock from an existing node_modules directory.
3. Use the exact Node in .nvmrc and bundled npm in package.json. The maintainer's
   project-local runtime is selected automatically when present. Stage only
   reviewed files, checking the diff for credentials and private paths.
4. Run `npm run release -- "commit message"` on main. Wait for it to finish.
   It runs npm ci, tests, typecheck, lint, production build and scanning, records
   the three digests, commits and pushes only main and the version tag. Original
   Kanban tag conflicts are archived locally. Never force-push or push all tags.
5. GitHub Actions independently rebuilds and checks the committed digests before
   publishing. The local command waits for success, verifies the release files
   and GitHub provenance against that tag and commit, then backs up and installs
   the verified assets. Report the release URL and installation status separately.
   Never restart Obsidian automatically.
6. On failure inspect Git and Actions first. Resume only the failed step. After
   a successful release, retry verification and installation with
   `npm run release:install` at the tagged commit. Never overwrite a published
   tag or issue another version merely to retry installation.

## Visual test routine

- After UI changes run `npm run test:visual` or the full test/build pipeline that includes it.
  Use the pinned toolchain. Use one offline browser worker. Never auto-open reports.
- Use synthetic data in `tests/visual/`. Never launch a desktop app, connect to a running
  browser or use a real vault to perform automated UI checks. If a host-only check is needed,
  report the limitation and ask before interacting with the user's desktop.
- Review `visual-results/report/index.html` or the PNGs under `visual-results/runs/`.
  Extend the scenarios for changed workflows. Do not commit generated reports or traces.
- Test infrastructure changes alone do not require a plugin version, installation or release.
