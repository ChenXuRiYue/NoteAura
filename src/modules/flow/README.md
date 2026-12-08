# 已废弃的 Flow 内置页面

本目录的任务流库、图和 YAML 编辑器、运行历史、字典及其前端 API 已退役。工作台已撤下入口，生产构建已排除页面和页面样式。源码和测试暂留在本目录，供清理时核对。

删除本目录时，可以一并移除 `@xyflow/react`、`elkjs`、`src/index.css` 中对应的 Tailwind 源码排除项，以及 `vitest.config.ts` 中本模块的覆盖率门槛。

旧页面专用的 Tauri 命令包括 `flow_build_draft`、`flow_list_folders`、`flow_create_folder` 和 `flow_delete_folder`。移除这些命令时可同步删除对应的 Tauri 注册。任务记录继续保留目录和画布布局字段，以兼容已保存的数据。

Flow 核心位于 `src-tauri/crates/na-flow`。桌面端仍通过后台调度触发已启用的任务，并使用 `na-data` 保存任务、运行日志和结果。桌面端启动时仍注册插件节点，插件宿主继续提供 `flow.list`。
