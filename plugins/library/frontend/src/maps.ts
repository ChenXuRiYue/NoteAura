export const palaceMaps = [
  {
    id: "classic",
    name: "经典书廊",
    description: "沿着拱顶回廊，慢慢翻阅深木书架。",
    background: 0x4e5750,
    daylight: { color: 0xffdfaa, intensity: 2.48 },
    ambient: { sky: 0xe0ece3, ground: 0x72604a, intensity: 1.37 },
    fill: { color: 0xc9dcd3, intensity: 0.6 },
  },
  {
    id: "daylight",
    name: "日光阅览室",
    description: "穿过落地窗与浅木书架之间的明亮长廊。",
    background: 0x9aa6a6,
    daylight: { color: 0xfff4e0, intensity: 2.8 },
    ambient: { sky: 0xe8f6ff, ground: 0x8f8270, intensity: 1.72 },
    fill: { color: 0xddeeff, intensity: 0.75 },
  },
] as const;

export type PalaceMap = (typeof palaceMaps)[number];
