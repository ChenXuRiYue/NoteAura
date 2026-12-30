import { BookOpen, Camera, Leaf, Pencil } from "lucide-react";
import { route, type Place } from "../../plugins/library/frontend/src/places";
import { sampleNotes } from "../fixtures/previewNotes";

export const objects = {
  pencil: { name: "铅笔", icon: Pencil },
  book: { name: "书", icon: BookOpen },
  leaf: { name: "叶子", icon: Leaf },
  camera: { name: "相机", icon: Camera },
};
export type Token = keyof typeof objects;
export const tokens = Object.keys(objects) as Token[];

export const spots = {
  crane: { label: "书案上的纸鹤", action: "纸鹤衔着", at: "纸鹤旁" },
  tree: { label: "月门后的银杏", action: "银杏枝头挂着", at: "银杏下" },
  lantern: { label: "桥尽头的宫灯", action: "宫灯照亮了", at: "宫灯下" },
};

export type Memory = { path: string; quote: string; token: Token; cue: string };
export type Memories = Partial<Record<Place, Memory>>;

type Extract = { quote: string; token: Token; scene: string; detail?: string };

// Hand-written suggestions for the four fictional notes only. A user can
// choose a different prop and rewrite the scene in their own words.
const extracts: Record<string, Extract[]> = {
  "随笔/沿河散步.md": [
    {
      quote: "全程约 4 公里，留出一小时在河边画速写。", token: "pencil",
      scene: "沿河画出四座桥，桥头大钟的分针刚好转了一圈。",
      detail: "每座桥代表一公里。铅笔让你想到画速写，分针转一圈就是一小时。",
    },
    { quote: "老桥 → 早市 → 芦苇滩 → 美术馆", token: "camera", scene: "咔嚓四声，桥头的菜篮穿过芦苇，变成一幅画。" },
  ],
  "阅读/十二月书单.md": [
    { quote: "《小王子》\n- 《瓦尔登湖》\n- 《看不见的城市》", token: "book", scene: "小王子划过瓦尔登湖，对岸的城市忽然消失了。" },
    { quote: "《瓦尔登湖》", token: "leaf", scene: "一片落叶变成小船，漂进瓦尔登湖。" },
  ],
  "随笔/冬天的植物园与玻璃温室.md": [
    { quote: "沿着木栈道往里走，一整排蕨类植物在头顶展开，像一把把撑开的伞。", token: "leaf", scene: "蕨叶一把接一把撑开，木栈道变成了伞廊。" },
    { quote: "温室外的树已经落光了叶子，玻璃上还凝着雾气。", token: "camera", scene: "镜头蒙上一层白雾，雾里只有光秃秃的树枝。" },
  ],
  "收集箱.md": [
    { quote: "冲洗照片，挑三张贴进手账", token: "camera", scene: "三张照片从镜头飞出来，正好贴满手账的一页。" },
    { quote: "整理散步路线", token: "pencil", scene: "一串歪歪扭扭的脚印，连成了一条散步路线。" },
  ],
};

export const notes = sampleNotes.map((note) => ({
  ...note, title: note.name.replace(/\.md$/, ""),
  excerpts: extracts[note.path].filter(({ quote }) => note.content.includes(quote)),
}));

export function suggest(place: Place, path: string, excerpt: Extract, token = excerpt.token): Memory {
  const { quote, scene } = excerpt;
  return { path, quote, token, cue: spots[place].action + objects[token].name + "，" + scene };
}

export function cueDetail(place: Place, memory: Memory) {
  const note = notes.find(({ path }) => path === memory.path);
  const excerpt = note?.excerpts.find(({ quote }) => quote === memory.quote);
  if (excerpt?.detail && memory.cue === suggest(place, memory.path, excerpt).cue) return excerpt.detail;
  return "想一想，画面中的哪个细节能提醒你说出下面这句话？";
}

// Separate from the release plugin's pins and from the workbench mock.
const key = "noteaura.preview.pavilion.v1";
export function readStudy() {
  const entries: Memories = {};
  try {
    const raw = localStorage.getItem(key);
    const stored = raw ? JSON.parse(raw) : {};
    for (const place of route) {
      const item = stored?.[place];
      if (!item || !tokens.includes(item.token) || typeof item.cue !== "string") continue;
      const note = notes.find(({ path }) => path === item.path);
      if (note?.excerpts.some(({ quote }) => quote === item.quote)) entries[place] = item;
    }
    return { entries, temporary: false };
  } catch {
    return { entries, temporary: true };
  }
}

export function writeStudy(entries: Memories) {
  try {
    if (Object.keys(entries).length) localStorage.setItem(key, JSON.stringify(entries));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
