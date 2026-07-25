# Note Aura

简体中文 | [English](doc/README.en.md)

[![Version](https://img.shields.io/github/package-json/v/ChenXuRiYue/NoteAura?style=flat-square)](https://github.com/ChenXuRiYue/NoteAura/releases)
[![Tests](https://img.shields.io/github/actions/workflow/status/ChenXuRiYue/NoteAura/test.yml?branch=main&style=flat-square&label=tests)](https://github.com/ChenXuRiYue/NoteAura/actions/workflows/test.yml)
[![License](https://img.shields.io/github/license/ChenXuRiYue/NoteAura?style=flat-square)](LICENSE.md)

Note Aura 是一款面向 **Git + Markdown 笔记仓库** 的本地优先桌面工作台。它不替代 Typora、Vim、VS Code 等编辑器，而是在仓库这一层补齐版本留痕、远程同步、静态站点发布、附件治理和自动化能力。

[下载最新版本](https://github.com/ChenXuRiYue/NoteAura/releases/latest) · [用户指南](doc/用户指南/README.md) · [安装说明](doc/发布/INSTALL.md) · [项目文档](doc/README.md) · [更新日志](doc/发布/CHANGELOG.md)

<a href="https://raw.githubusercontent.com/ChenXuRiYue/image-cloud/main/global/image-20260705140659585.png"><img src="https://raw.githubusercontent.com/ChenXuRiYue/image-cloud/main/global/image-20260705140659585.png" alt="Note Aura Git 变更工作台" width="920"></a>

## 核心能力

| 能力 | 当前支持 |
| --- | --- |
| Git 工作台 | 打开与恢复仓库、状态与 diff、选择性提交、历史、分支、远端、clone/fetch/pull/push。 |
| Flow 自动化 | 使用 YAML 组织事件与节点，创建、保存、启停和手动运行工作流。 |
| 设置与数据空间 | 管理软件数据目录与同步、全局/仓库级 Git 身份和凭据、远端仓库及侧边栏布局。 |
| 插件体系 | 发现、安装、更新、卸载内置插件；通过受控 Extension API 和独立 Rust 宿主运行。 |
| 发布插件 | 扫描 Markdown、构建静态 HTML、预览结果，并发布到 GitHub Pages 仓库。 |
| 附件插件 | 盘点本地与远程附件、分析引用关系，并将 Markdown 本地图片迁移到 GitHub 图床。 |

Note Aura 坚持本地优先：笔记和配置默认保存在本机。只有在你主动配置 Git remote、Pages 发布或数据空间同步时，应用才会访问对应远端。

## 快速开始

正式安装包由 GitHub Releases 提供：

| 平台 | 发布资产 |
| --- | --- |
| macOS | Apple Silicon 安装包 |
| Windows | Windows 安装包 |
| Linux | Linux 安装包 |

安装后，先打开一个已有的 Git + Markdown 仓库：

1. 在 **Git** 中检查变更、提交历史、分支和远端。
2. 在 **设置** 中配置数据空间、Git 身份、凭据和侧边栏。
3. 在 **插件** 中安装或更新 **发布**、**附件** 等随应用提供的插件。
4. 需要对外分享时，用发布插件选择文档范围并构建或推送站点。
5. 需要复用操作时，在 **Flow** 中保存并手动运行工作流。

> Note Aura 仍处于 `0.1.x` 阶段。执行 push、公开发布或附件迁移前，请先确认目标仓库、文档范围和凭据配置。

完整操作链路：

- [图库管理与附件迁移](doc/用户指南/图库与附件迁移.md)
- [静态网站构建与发布](doc/用户指南/静态网站发布.md)

## 开发

前置环境：Node.js 22、Rust stable，以及当前平台所需的 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)。

```bash
npm ci
npm run tauri dev
```

`tauri dev` 会自动准备插件宿主和内置插件。只调试前端界面时可运行 `npm run dev`。

提交前快速检查：

```bash
npm run test:fast
npm run build
```

发布前完整验收：

```bash
npm run verify
```

完整验收依次执行质量门禁、测试基础设施自检、插件准备、生产构建、全量测试和性能检查。

## 架构概览

```text
React 19 + TypeScript + Vite
              |
       Tauri 2 command/event
              |
Core: na-git / na-data / na-flow / na-files
              |
Extension API + na-plugin-host
              |
Built-in plugins: site-publisher / attachment-manager
```

- Git、Flow、设置和插件管理随主应用编译，属于 Core。
- **发布** 与 **附件** 是可安装、更新和卸载的内置插件。
- 插件通过版本化 API 使用文件、Git、数据和 shell 能力，不直接链接 Core crate。

详细设计、模块状态和开发规范见 [文档索引](doc/README.md)。

## 当前边界

- 插件市场当前只管理随应用提供的插件，暂不支持远程第三方分发。
- Flow 支持手动执行，定时器、文件监听和后台自动调度仍在规划中。
- Git pull 仅支持 fast-forward；复杂冲突需要使用外部 Git 工具处理。
- 私有数据已做命名空间隔离和界面掩码，尚未接入系统钥匙串或加密存储。

## 项目信息

[安装说明](doc/发布/INSTALL.md) · [更新日志](doc/发布/CHANGELOG.md) · [隐私说明](doc/发布/PRIVACY.md) · [安全政策](.github/SECURITY.md) · [发布清单](doc/发布/RELEASE_CHECKLIST.md) · [MIT License](LICENSE.md)
