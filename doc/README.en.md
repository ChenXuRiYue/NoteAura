# Note Aura

[简体中文](../README.md) | English

[![Version](https://img.shields.io/github/package-json/v/ChenXuRiYue/NoteAura?style=flat-square)](https://github.com/ChenXuRiYue/NoteAura/releases)
[![Tests](https://img.shields.io/github/actions/workflow/status/ChenXuRiYue/NoteAura/test.yml?branch=main&style=flat-square&label=tests)](https://github.com/ChenXuRiYue/NoteAura/actions/workflows/test.yml)
[![License](https://img.shields.io/github/license/ChenXuRiYue/NoteAura?style=flat-square)](../LICENSE.md)

Note Aura is a local-first desktop workspace for **Git-backed Markdown note repositories**. It does not replace editors such as Typora, Vim, or VS Code. Instead, it adds version history, remote synchronization, static-site publishing, attachment management, and automation at the repository layer.

[Download the latest release](https://github.com/ChenXuRiYue/NoteAura/releases/latest) · [User guide (Chinese)](用户指南/README.md) · [Installation](发布/INSTALL.md) · [Documentation](README.md) · [Changelog](发布/CHANGELOG.md)

<a href="https://raw.githubusercontent.com/ChenXuRiYue/image-cloud/main/global/image-20260705140659585.png"><img src="https://raw.githubusercontent.com/ChenXuRiYue/image-cloud/main/global/image-20260705140659585.png" alt="Note Aura Git changes workspace" width="920"></a>

## Features

| Area | Current support |
| --- | --- |
| Git workspace | Open and restore repositories, inspect status and diffs, create selective commits, browse history, manage branches and remotes, and run clone/fetch/pull/push. |
| Flow automation | Compose events and nodes in YAML, then create, save, enable, disable, and manually run workflows. |
| Settings and data space | Manage the application data location and sync, global/repository Git identities and credentials, remotes, and sidebar layout. |
| Plugin system | Discover, install, update, and uninstall bundled plugins running through a controlled Extension API and an isolated Rust host. |
| Site Publisher plugin | Scan Markdown, build and preview static HTML, and publish the result to a GitHub Pages repository. |
| Attachment Manager plugin | Inventory local and remote assets, inspect references, and migrate local Markdown images to GitHub-backed image hosting. |

Note Aura remains local-first: notes and settings stay on your machine by default. The application accesses a remote only after you configure Git remotes, Pages publishing, or data-space synchronization.

## Quick Start

Official installers are published through GitHub Releases:

| Platform | Release asset |
| --- | --- |
| macOS | Apple Silicon installer |
| Windows | Windows installer |
| Linux | Linux installer |

After installation, start with an existing Git-backed Markdown repository:

1. Use **Git** to inspect changes, history, branches, and remotes.
2. Use **Settings** to configure the data space, Git identities, credentials, and sidebar.
3. Use **Plugins** to install or update bundled tools such as Site Publisher and Attachment Manager.
4. When content is ready to share, select its scope and build or publish it with Site Publisher.
5. Save repeated operations as a **Flow** and run them manually when needed.

> Note Aura is still in the `0.1.x` stage. Verify the destination repository, publishing scope, and credentials before pushing, publishing publicly, or migrating attachments.

## Development

Prerequisites: Node.js 22, stable Rust, and the platform-specific [Tauri 2 system dependencies](https://v2.tauri.app/start/prerequisites/).

```bash
npm ci
npm run tauri dev
```

`tauri dev` prepares the plugin host and bundled plugins automatically. Use `npm run dev` when working on the frontend only.

Fast pre-commit checks:

```bash
npm run test:fast
npm run build
```

Full pre-release verification:

```bash
npm run verify
```

The full verification command runs quality gates, test-infrastructure self-tests, plugin preparation, a production build, full tests, and performance checks.

## Architecture

```text
React 19 + TypeScript + Vite
              |
       Tauri 2 command/event
              |
Core: na-git / na-data / na-flow / na-files
              |
Extension API + na-plugin-host
              |
Bundled plugins: site-publisher / attachment-manager
```

- Git, Flow, Settings, and Plugin Manager are Core capabilities compiled with the application.
- Site Publisher and Attachment Manager are bundled plugins that can be installed, updated, and uninstalled.
- Plugins use file, Git, data, and shell capabilities through a versioned API instead of linking Core crates directly.

See the [documentation index](README.md) for detailed designs, module status, and development conventions.

## Current Boundaries

- Plugin Manager currently handles bundled plugins only; remote third-party distribution is not supported yet.
- Flow supports manual runs; schedules, file watchers, and background dispatch are planned.
- Git pull is fast-forward only; use an external Git tool for complex conflicts.
- Private data uses namespace isolation and masked UI fields, but system-keychain and encrypted storage are not implemented yet.

## Project Information

[Installation](发布/INSTALL.md) · [Changelog](发布/CHANGELOG.md) · [Privacy](发布/PRIVACY.md) · [Security](../.github/SECURITY.md) · [Release checklist](发布/RELEASE_CHECKLIST.md) · [MIT License](../LICENSE.md)
