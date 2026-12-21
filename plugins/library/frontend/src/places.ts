export const pavilion = { x: 8.65, z: -5.65, deck: 0.36, lampX: 8.83 };
export const readingBay = { front: 4.89, rail: 5.09, east: 3.32 };
export const gate = { x: -1.4, y: 1.38, radius: 0.96, halfPassage: 0.57 };
export const places = {
  crane: { name: "纸鹤", eye: [0.45, 1.55, 5.58], look: [0.45, 0.99, 0] },
  tree: { name: "银杏", eye: [-1.29, 1.48, 1.92], look: [-1.61, 1.46, -2.65] },
  lantern: { name: "宫灯", eye: [4.86, 1.87, pavilion.z], look: [pavilion.lampX, 1.91, pavilion.z] },
} as const;

export type Place = keyof typeof places;
export const route = Object.keys(places) as Place[];
export type Pins = Partial<Record<Place, string>>;

export function floorHeight(x: number, z: number) {
  if (z > -3.5) return 0;
  return pavilion.deck * Math.min(1, Math.max(0, (x - 2.5) / 2));
}

export function canStand(x: number, z: number) {
  if (z > readingBay.rail + 0.22 && z < 6.72 && x >= 1.12 && x < readingBay.east - 0.25) return true;
  if (z > 2.52 && z < 6.72 && x > -3.35 && x < 1.12) {
    if (Math.abs(x + 1.5) < 0.26 && z < 2.94) return false;
    return z < 2.99 || z > 4.84 || x < -2.84 || x > 0.32;
  }
  if (z > 0.36 && z <= 2.52) return x > -3.35 && x < 0.24 + 0.29 * z;
  if (z >= -0.36 && z <= 0.36) return Math.abs(x - gate.x) < gate.halfPassage - 0.1;
  if (z < -0.36 && z > -6.33 && x > -3.98 && x < 0.41) {
    if (z > -4.95 && x > -0.06) return false;
    return Math.hypot(x + 2.92, z + 2.6) > 0.65;
  }
  if (x >= 0.41 && x < pavilion.x - 1.85) return Math.abs(z - pavilion.z) < 0.64;
  return Math.abs(x - pavilion.x) < 1.86 && Math.abs(z - pavilion.z) < 1.54
    && (Math.abs(x - pavilion.x) > 1.33 || Math.abs(z - pavilion.z) > 0.95);
}
