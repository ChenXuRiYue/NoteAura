import type { FilePreview, ImagePreview } from "./host";
import type { FileEntry } from "./model";

const sections = ["阅读", "学习", "项目", "周记"];
const exampleImage = "附件/经典书廊.jpg";
const topics = [
  "整理每周回顾", "补充项目阅读笔记", "更新写作素材与摘录", "归纳 TypeScript 类型笔记",
  "更新本周阅读清单", "记录插件开发思路", "整理知识库索引", "补充图书馆场景草图",
  "记录一次重构的取舍", "更新读书笔记", "收录设计参考", "修订学习路线",
  "整理收件箱", "补充会议纪要", "归档已完成的项目", "更新个人知识库目录",
];

export const demoFiles = {
  root: "示例笔记库",
  truncated: false,
  entries: [...Array.from({ length: 420 }, (_, index): FileEntry => {
    const name = `${topics[index % topics.length]} ${Math.floor(index / topics.length) + 1}.md`;
    return { name, path: `${sections[Math.floor(index / 4) % sections.length]}/${name}` };
  }), { name: "经典书廊.jpg", path: exampleImage }],
};

export async function readDemoWorkspaceFile(path: string): Promise<FilePreview> {
  const file = demoFiles.entries.find((entry) => entry.path === path);
  if (!file) return { status: "missing" };
  const illustrated = file.name.startsWith("整理每周回顾");
  const notes = illustrated
    ? "\n\n## 空间速记\n\n> 暖光留在书架上，阅览区保持安静。\n\n![经典书廊](/附件/经典书廊.jpg)"
    : "";
  return {
    status: "text",
    content: `# ${file.name.slice(0, -3)}\n\n今天重新翻阅了这一周的笔记，把散落的摘录收拢到同一页。\n\n## 接下来\n\n- [x] 重读标注过的章节，核对摘录的上下文。\n- [ ] 将能独立使用的段落整理成常青笔记。${notes}`,
    truncated: false,
  };
}

export async function readDemoImage(path: string): Promise<ImagePreview> {
  return path === exampleImage
    ? { status: "image", dataUrl: new URL("./assets/classic.jpg", import.meta.url).href }
    : { status: "missing" };
}
