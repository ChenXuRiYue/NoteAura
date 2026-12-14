export const palaceMaps = [
  {
    id: "moon",
    name: "月穹中庭",
    description: "穿过星空拱顶，在悬月下翻阅笔记。",
    background: 0x0a1424,
    daylight: { color: 0xa8c9ff, intensity: 2.0 },
    ambient: { sky: 0xb5c9ea, ground: 0x805c44, intensity: 2.15 },
    fill: { color: 0xffc487, intensity: 1.2 },
  },
  {
    id: "lantern",
    name: "浮灯水榭",
    description: "沿栈桥走向落日，看天灯映在水面。",
    background: 0x9a5c60,
    daylight: { color: 0xffc49a, intensity: 1.85 },
    ambient: { sky: 0xffdbcc, ground: 0x876052, intensity: 1.6 },
    fill: { color: 0x9bb7ff, intensity: 1.12 },
  },
  {
    id: "classic",
    name: "经典书廊",
    description: "午后斜阳穿过拱窗，照亮胡桃木书架。",
    background: 0x4e5750,
    daylight: { color: 0xffdfaa, intensity: 2.48 },
    ambient: { sky: 0xe0ece3, ground: 0x72604a, intensity: 1.37 },
    fill: { color: 0xc9dcd3, intensity: 0.6 },
  },
  {
    id: "daylight",
    name: "日光阅览室",
    description: "在雪山与湖光之间，翻开一页笔记。",
    background: 0x9aa6a6,
    daylight: { color: 0xfff4e0, intensity: 2.8 },
    ambient: { sky: 0xe8f6ff, ground: 0x8f8270, intensity: 1.72 },
    fill: { color: 0xddeeff, intensity: 0.75 },
  },
] as const;

export type PalaceMap = (typeof palaceMaps)[number];
