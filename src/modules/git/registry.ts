import { ClipboardIcon, ClockIcon } from "@phosphor-icons/react";

import type { GitViewDescriptor } from "./types";
import { ChangesView } from "./views/ChangesView";
import { HistoryView } from "./views/HistoryView";

/**
 * Git 二级视图注册表。
 * pinned: true(默认) → 固定展示在二级栏
 * pinned: false → 归入 "..." 折叠区
 */
export const gitViews: GitViewDescriptor[] = [
  {
    id: "changes",
    name: "待记录",
    icon: ClipboardIcon,
    panel: ChangesView,
    pinned: true,
  },
  {
    id: "history",
    name: "版本历史",
    icon: ClockIcon,
    panel: HistoryView,
    pinned: true,
  },
];
