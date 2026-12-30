import type { DiffPatch } from "../../src/modules/git/components/DiffPanel";

// Fictional content for the standalone preview. One entry per file lets the real
// tree, long-name truncation, line wrapping and history share the same sample.
const edits: Record<string, string[]> = {
  "随笔/沿河散步.md": [
    " # 沿河散步",
    " ",
    " 周六清晨，从老桥出发，沿着河的北岸往东走。",
    " ",
    " ## 路线",
    "-老桥 → 码头 → 美术馆",
    "+老桥 → 早市 → 芦苇滩 → 美术馆",
    "+全程约 4 公里，留出一小时在河边画速写。",
    " ",
    " ## 出门前",
    "-[ ] 查天气",
    "+[x] 查天气",
    "+[ ] 带一本口袋速写本和两支铅笔",
    " [ ] 给相机充电",
  ],
  "阅读/十二月书单.md": [
    " # 十二月书单",
    " ",
    " - 《小王子》",
    "+- 《瓦尔登湖》",
    "+- 《看不见的城市》",
  ],
  "随笔/冬天的植物园与玻璃温室.md": [
    "+# 冬天的植物园与玻璃温室",
    "+",
    "+温室外的树已经落光了叶子，玻璃上还凝着雾气。沿着木栈道往里走，一整排蕨类植物在头顶展开，像一把把撑开的伞。",
  ],
  "收集箱.md": [" # 收集箱", " ", "-[ ] 整理散步路线", "+[ ] 冲洗照片，挑三张贴进手账"],
};

export const noteChanges = Object.entries(edits).map(([path, lines]) => ({
  path, kind: lines.every((line) => line.startsWith("+")) ? "Added" : "Modified", staged: false,
}));

export const sampleNotes = Object.entries(edits).map(([path, lines]) => ({
  path,
  name: path.split("/").pop()!,
  content: lines.filter((line) => !line.startsWith("-")).map((line) => line.slice(1)).join("\n"),
}));

export function noteDiff(path: string): DiffPatch | null {
  const lines = edits[path];
  if (!lines) return null;
  const additions = lines.filter((line) => line.startsWith("+")).length;
  const deletions = lines.filter((line) => line.startsWith("-")).length;
  const header = `@@ -1,${lines.length - additions} +1,${lines.length - deletions} @@`;
  return { path, additions, deletions, patch: [header, ...lines].join("\n") };
}
