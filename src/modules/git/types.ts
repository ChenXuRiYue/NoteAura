import type { ComponentType } from "react";
import type { NavigationIconName } from "@/shared/icons/navigation";

export interface RepoOverview {
  path: string;
  current_branch: string;
  is_dirty: boolean;
  changed_count: number;
  remote_url: string | null;
}

export interface GitViewProps {
  overview: RepoOverview | null;
  recentRepos: string[];
  sessionGeneration: number;
  openRepository: (path: string) => Promise<void>;
  openNoteLibrary: (path: string) => Promise<boolean>;
  refreshRepository: () => Promise<void>;
}

/** Git 二级视图描述 */
export interface GitViewDescriptor {
  /** 唯一标识 */
  id: string;
  /** tooltip 名称 */
  name: string;
  /** 二级栏图标 */
  icon: NavigationIconName;
  /** 内容区组件 */
  panel: ComponentType<GitViewProps>;
  /**
   * 是否固定展示在二级栏中。
   * true(默认):直接显示图标
   * false:归入 「...」折叠区,点击后才展开
   */
  pinned?: boolean;
}
