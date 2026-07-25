# 发布检查清单

本文档记录 Note Aura 各版本发布前应确认的事项。安装包由 GitHub Actions 构建，但正式发布前仍应按本清单逐项检查。

## 版本信息

- [ ] `package.json` 版本号正确。
- [ ] `src-tauri/tauri.conf.json` 版本号正确。
- [ ] `src-tauri/Cargo.toml` 与 workspace crate 版本号正确。
- [ ] 内置插件版本和 `engines.noteaura` 兼容范围正确。
- [ ] `CHANGELOG.md` 已新增本次版本说明。
- [ ] `../../README.md` 与 `../README.en.md` 的功能说明和链接正确。
- [ ] Git tag 名称与版本一致，例如 `v0.2.0`。

## 构建与测试

- [ ] 统一验收通过：`npm run verify`。
- [ ] 主要模块完成手动烟测：Git、Flow、设置、插件管理、发布、附件管理。
- [ ] 发布任务不会包含私有笔记或敏感路径。
- [ ] Flow 执行日志没有暴露 token。

## 发布资产

- [ ] 生成 Apple Silicon DMG。
- [ ] 生成 Windows 安装包。
- [ ] 生成 Linux 安装包。
- [ ] 应用图标、应用名、版本号、bundle identifier 正确。
- [ ] DMG 可打开，应用可拖入 `Applications`。
- [ ] 各平台至少完成一次新安装启动；macOS 额外验证升级覆盖安装。

## 签名、公证与校验

- [ ] macOS 应用已使用 Developer ID 签名。
- [ ] DMG 或应用已完成 Apple notarization。
- [ ] staple 结果已验证。
- [ ] Gatekeeper 检查通过。
- [ ] 生成 `SHA256SUMS.txt`。
- [ ] Release 页面中的校验值与本地文件一致。

## 文档

- [ ] `INSTALL.md` 与本次安装包架构一致。
- [ ] `PRIVACY.md` 覆盖新增数据流。
- [ ] `../../.github/SECURITY.md` 覆盖新增安全报告方式。
- [ ] `../../LICENSE.md` 存在且符合项目预期。
- [ ] `../用户指南/` 中的图库迁移、站点发布步骤与当前界面一致，并保留删除本地附件、替换发布目录等安全提示。
- [ ] Release notes 写清楚新增能力、已知限制和升级建议。

## 发布

- [ ] GitHub Release 标题使用版本号，例如 `Note Aura v0.2.0`。
- [ ] 上传 DMG、校验文件和必要的 updater 元数据。
- [ ] Release notes 包含系统要求、下载建议和已知限制。
- [ ] 下载链接经过验证。
- [ ] 发布后从 GitHub Release 重新下载安装包并完成一次安装烟测。

## 发布后

- [ ] 观察 Issues 和用户反馈。
- [ ] 如发现安全问题，按 `../../.github/SECURITY.md` 流程处理。
- [ ] 如发现安装包问题，撤回或标记受影响资产，并发布修复说明。
- [ ] 将下一版本计划记录到项目文档或 Issues。
