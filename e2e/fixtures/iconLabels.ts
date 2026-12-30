import type { NavigationIconName } from "../../src/shared/icons/navigation";

export const iconLabels = {
  book: "笔记库", attachment: "附件", send: "发布", palace: "记忆宫殿", plugins: "插件", settings: "设置", more: "更多",
  changes: "待记录", history: "版本历史", scan: "扫描盘点", globe: "域名统计", image: "图库配置", upload: "附件迁移",
  tasks: "任务", archive: "范围", confirm: "执行", inbox: "全部附件", audio: "音频", link: "链接", orphan: "孤立附件",
  package: "通用插件", bot: "助手", chart: "图表", code: "代码", database: "数据", search: "搜索",
  shield: "安全", terminal: "终端", wand: "工具", workflow: "任务流",
} satisfies Record<NavigationIconName, string>;
