# Changelog

All notable changes to Note Aura are documented in this file.

This project follows a lightweight form of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versioning while the public API and release process mature.

## [Unreleased]

### Added

- Bundled plugin runtime with discovery, installation, update, removal, versioned Extension APIs, and an isolated Rust plugin host.
- Attachment Manager for repository asset inventory, reference analysis, domain governance, previews, and GitHub image migration.
- End-user guides for unified gallery migration and GitHub Pages site publishing, including safety checks, verification, and troubleshooting.
- Central Settings workspace for the software data space, data synchronization, global and repository-level Git identities, remote credentials, and sidebar preferences.
- Persistent secondary-page state, configurable sidebar ordering and visibility, cross-layer test reports, quality baselines, and performance gates.
- Unified `npm run verify` entry point for pre-release quality, build, plugin, test, and performance checks.

### Changed

- Standardized the product display name as Note Aura and renamed internal packages from the earlier `gt-*` prefix to `na-*`.
- Moved Pages publishing out of Core into the bundled Site Publisher plugin.
- Reorganized frontend and Rust code around explicit Core, data-domain, plugin-host, and Extension API boundaries.
- Consolidated data-space and Git configuration into Settings while keeping repository operations in the Git workspace.

### Fixed

- Improved release builds, cross-platform CI, plugin test preparation, attachment migration error handling, publishing state synchronization, and Git loading performance.

## [0.1.3] - 2026-07-05

### Changed

- Removed the macOS Intel target from the installer matrix; macOS releases now target Apple Silicon.
- Synchronized application and Rust workspace versions for the `0.1.3` release.

## [0.1.2] - 2026-07-05

### Fixed

- Configured OpenSSL correctly for macOS release builds.
- Synchronized application and Rust workspace versions for the `0.1.2` release.

## [0.1.1] - 2026-07-05

### Added

- Added Linux, macOS, and Windows installer jobs to the GitHub release workflow.
- Completed the initial installation, privacy, security, changelog, and release-checklist documents.

## [0.1.0] - 2026-07-05

### Added

- First public release of Note Aura, a desktop companion for Git-backed Markdown note repositories.
- Git workspace support: open repositories, inspect working tree changes, view file diffs, create commits, browse history, manage branches, and work with remotes.
- Publishing support: configure publishing tasks, scan Markdown document scopes, build static HTML output, and push generated pages through a target repository workflow.
- Flow support: create, save, enable, disable, delete, and manually run YAML-based local automation flows.
- Data center support: browse local namespaces, inspect and manage key-value records, switch profile/environment context, and configure optional remote sync.
- Credential and remote configuration views for Git and data-center workflows.

### Notes

- The first release is focused on macOS desktop usage.
- Installer generation, signing, notarization, checksum generation, and release upload are expected to be handled by the release flow.
- Automatic application update packages are not part of the first release assets unless the release flow explicitly adds Tauri updater metadata and signatures.

### Known Limitations

- The macOS package may be architecture-specific depending on the release flow output, for example Apple Silicon only.
- Flow currently supports manual local execution; scheduled and background runners are future work.
- Data-center remote sync is available, but users should treat credential and configuration repositories carefully and avoid committing private tokens.
