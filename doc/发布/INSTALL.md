# 安装说明

本文档面向 Note Aura 的正式发布包。安装包由 GitHub Actions 构建，请只从项目的 [GitHub Releases](https://github.com/ChenXuRiYue/NoteAura/releases) 页面下载。

## 系统要求

- Windows、Linux，或 Apple Silicon Mac。
- Git 已安装，并且可以从命令行访问。
- 使用 GitHub 备份、Pages 发布、附件迁移或数据空间远程同步时，需要网络连接和对应仓库权限。

当前自动发布流程不生成 Intel Mac 安装包。

## 选择安装包

Release 页面会按平台生成资产，实际文件名可能随 Tauri 版本变化：

| 平台 | 建议选择 |
| --- | --- |
| macOS Apple Silicon | 带 `aarch64` 标识的 `.dmg` |
| Windows | `.msi` 或 `.exe` 安装包 |
| Linux | `.AppImage`、`.deb` 或 `.rpm` |

如果 Release 提供 `SHA256SUMS.txt`，建议在安装前核对摘要。例如：

```bash
shasum -a 256 /path/to/Note-Aura_VERSION_aarch64.dmg
```

## 安装

### macOS

1. 打开 DMG。
2. 将 `Note Aura.app` 拖入 `Applications`。
3. 从 `Applications` 启动应用。

如果 macOS 提示无法验证开发者，请先确认文件来自官方 Release，并查看该版本是否声明已完成签名和公证。预发布版本可能需要在“系统设置 → 隐私与安全性”中手动允许启动。

### Windows

1. 运行下载的 `.msi` 或 `.exe`。
2. 按安装向导完成安装。
3. 从开始菜单启动 Note Aura。

### Linux

- `.AppImage`：添加执行权限后直接运行。
- `.deb`：使用系统软件中心或 `apt` 安装。
- `.rpm`：使用系统软件中心或 `dnf` 安装。

不同发行版可能还需要 WebKitGTK 等 Tauri 运行依赖，具体以 [Tauri 2 Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux) 为准。

## 首次使用

Note Aura 不替代 Markdown 编辑器。建议先准备一个已有的 Git + Markdown 仓库：

1. 在 Git 工作台打开仓库，检查变更、历史、分支和远端。
2. 在设置中配置软件数据空间、Git 提交身份、仓库凭据和侧边栏。
3. 在插件管理中安装随应用提供的发布或附件管理插件。
4. 执行公开发布、push 或附件迁移前，再次核对目标仓库和权限。

## 本地数据

Note Aura 默认将应用配置、工作区状态、凭据记录和插件数据保存在：

```text
~/.noteaura/
```

发布构建也可能在用户选择的仓库内写入工作目录或输出目录。请根据备份策略决定是否加入 `.gitignore`。

不要把 `~/.noteaura/` 整体提交到公开仓库。

## 升级

1. 提交或备份重要笔记仓库。
2. 退出正在运行的 Note Aura。
3. 下载并安装新版本。
4. 启动应用，确认仓库、数据空间、插件和凭据状态正常。

macOS 可用新版 `Note Aura.app` 覆盖旧版；Windows 和 Linux 按对应安装包的升级流程操作。

## 卸载与清理

先使用系统方式卸载应用。卸载程序不会主动删除你的笔记仓库。

如需同时清理 Note Aura 的本地配置和状态，可删除：

```bash
rm -rf ~/.noteaura/
```

此操作不可恢复，会移除本地配置、工作区状态、同步信息、凭据记录和插件数据。执行前请确认不再需要这些内容。
