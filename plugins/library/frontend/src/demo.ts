import type { FilePreview } from "./host";
import type { FileEntry, VersionEntry } from "./model";

const sections = ["阅读", "学习", "项目", "周记"];
const topics = [
  "整理每周回顾", "补充项目阅读笔记", "更新写作素材与摘录", "归纳 TypeScript 类型笔记",
  "更新本周阅读清单", "记录插件开发思路", "整理知识库索引", "补充图书馆场景草图",
  "记录一次重构的取舍", "更新读书笔记", "收录设计参考", "修订学习路线",
  "整理收件箱", "补充会议纪要", "归档已完成的项目", "更新个人知识库目录",
];

export const demoLibrary = {
  mode: "versions" as const,
  root: "示例笔记库",
  available: true,
  entries: Array.from({ length: 620 }, (_, index): VersionEntry => ({
    id: `demo-${index}`,
    message: `${topics[index % topics.length]}\n\n补充相关段落，梳理引用链接，并记录下一步的阅读线索。`,
    time: new Date(Date.UTC(2024, 6, 1 + index, 8, index % 60)).toISOString(),
  })),
};

export const demoFiles = {
  mode: "files" as const,
  root: demoLibrary.root,
  truncated: false,
  entries: Array.from({ length: 420 }, (_, index): FileEntry => {
    const name = `${topics[index % topics.length]} ${Math.floor(index / topics.length) + 1}.md`;
    return { name, path: `${sections[Math.floor(index / 4) % sections.length]}/${name}` };
  }),
};

export async function readDemoWorkspaceFile(path: string): Promise<FilePreview> {
  const file = demoFiles.entries.find((entry) => entry.path === path);
  if (!file) return { status: "missing" };
  return {
    status: "text",
    content: `# ${file.name.slice(0, -3)}\n\n今天重新翻阅了这一周的笔记，把散落的摘录收拢到同一页。\n\n## 接下来\n\n- 重读标注过的章节，核对摘录的上下文。\n- 将能独立使用的段落整理成常青笔记。`,
    removed: false,
    truncated: false,
  };
}

export async function readDemoVersionFiles() {
  return ["阅读笔记.md", "待读清单.txt"];
}

export async function readDemoVersionFile(versionId: string, path: string): Promise<FilePreview> {
  const entry = demoLibrary.entries.find(({ id }) => id === versionId);
  if (!entry) return { status: "missing" };
  const [title] = entry.message.split("\n");
  const content = path.endsWith(".md")
    ? `# ${title}\n\n今天重新翻阅了这一周的笔记，把散落的摘录收拢到同一页。\n\n## 阅读线索\n\n- 重读标注过的章节，核对摘录的上下文。\n- 将能独立使用的段落整理成常青笔记。\n- 把还没有想清楚的问题留到下一次回顾。`
    : "重读上周标注的章节\n查找两篇相关参考\n回顾这一周的摘录";
  return { status: "text", content, removed: false, truncated: false };
}
