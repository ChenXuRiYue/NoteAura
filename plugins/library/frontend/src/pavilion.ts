import * as THREE from "three";

import type { Workshop, XYZ } from "./garden";
import { floorHeight, pavilion } from "./places";

export function buildPavilion(w: Workshop) {
  const { garden, rod, box, mesh, glow, tile, ridge, ink, stone, dark, wood, gold, ivory, paper } = w;
  const { x: cx, z: cz, deck } = pavilion;
  const height = (x: number) => floorHeight(x, cz);
  // Piers, cross planks and the central rise share a single walkable surface.
  for (let i = 0; i < 36; i++) {
    const x = 0.49 + i * 0.174;
    box([x, height(x) - 0.035, cz], [0.172, 0.07, 1.72], wood).rotation.z =
      Math.atan2(height(x + 0.087) - height(x - 0.087), 0.174);
  }
  for (const side of [-1, 1]) {
    const z = cz + 0.803 * side;
    const posts = [0.43, 1.46, 2.5, 3.5, 4.5, 5.54, 6.58];
    for (const [i, x] of posts.entries()) {
      const y = height(x);
      if (i % 2 === 0) {
        box([x, y / 2 - 0.29, z - side * 0.126], [0.285, y + 0.46, 0.36], ink);
        box([x, y - 0.205, z - side * 0.126], [0.414, 0.085, 0.46], stone);
      }
      box([x, y + 0.22, z], [0.056, 0.57, 0.056], wood);
      box([x, y + 0.52, z], [0.071, 0.035, 0.071], gold);
      if (!i) continue;
      const prev = posts[i - 1], rise = y - height(prev);
      for (const h of [-0.107, 0.24, 0.45]) {
        const d = h < 0 ? 0.14 : 0.046;
        box([(prev + x) / 2, y - rise / 2 + h, z], [Math.hypot(x - prev, rise), d, d],
          h < 0 ? dark : wood).rotation.z = Math.atan2(rise, x - prev);
      }
    }
  }

  box([cx, -0.077, cz], [4.14, 0.74, 4.14], ink);
  box([cx, deck - 0.046, cz], [4.23, 0.092, 4.23], stone);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = cx + sx * 1.68, z = cz + sz * 1.68;
    rod([x, deck, z], [x, 2.81, z], 0.081, wood, 0.079, 16);
    for (const y of [0.53, 2.42, 2.48]) box([x, y, z], [0.184, 0.033, 0.184], gold);
    box([x, deck + 0.075, z], [0.252, 0.15, 0.252], ink);
    for (let j = 0; j < 3; j++) {
      const width = 0.224 + j * 0.115;
      box([x, 2.55 + j * 0.08, z], [width, 0.082, width], wood);
    }
  }
  for (let i = 0; i < 4; i++) {
    const side = new THREE.Group();
    side.position.set(cx, 0, cz);
    side.rotation.y = i * Math.PI / 2;
    garden.add(side);
    side.add(box([0, 2.64, 1.68], [3.91, 0.151, 0.168], wood),
      box([0, 2.78, 1.81], [4.46, 0.114, 0.22], dark),
      box([0, 2.39, 1.68], [3.37, 0.042, 0.073], wood));
    for (let k = -15; k <= 15; k++) {
      side.add(box([k * 0.1, 2.49, 1.68], [0.024, 0.16, 0.043], wood));
    }
    for (const sign of [-1, 1]) {
      if (i === 0 && sign < 0 || i === 3 && sign > 0) continue;
      for (const h of [0.54, 0.83, 1.97, 2.28]) {
        side.add(box([sign * 1.43, h, 1.68], [0.42, 0.036, 0.051], wood));
      }
      for (const distance of [1.25, 1.49]) {
        side.add(box([sign * distance, 1.39, 1.68], [0.05, 2.05, 0.052], wood));
      }
    }
    // Each rib follows the same concave sweep, including the upswept corners.
    for (let j = -19; j <= 19; j++) {
      const t = j / 19;
      const path: XYZ[] = [];
      for (let k = 0; k <= 5; k++) {
        const u = k / 5;
        const r = 2.38 - u * 2.29;
        path.push([r * t, 2.79 + 1.03 * u ** 2 + 0.38 * t ** 6 * (1 - u) ** 2, r]);
      }
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1], b = path[k];
        side.add(rod(a, b, 0.084, tile, 0.084, 7));
        const rib = rod(a, b, j === 19 ? 0.072 : 0.026, ridge);
        rib.position.y += 0.076;
        side.add(rib);
      }
      side.add(rod(path[0], [path[0][0], path[0][1], 2.425], 0.052, tile));
    }
    for (let j = 0; j < 7; j++) {
      side.add(box([j * 0.59 - 1.77, 0.16, 2.074], [0.582, 0.192, 0.04], stone));
    }
  }
  for (const [y, r] of [[3.91, 0.143], [4.08, 0.077]]) {
    mesh(new THREE.SphereGeometry(r, 16, 12), tile, [cx, y, cz]);
  }
  // Offset the pendant slightly along the ridge to clear the near post from the study.
  const lampX = pavilion.lampX;
  const lampY = 2.06;
  rod([lampX, 2.49, cz], [lampX, 3.85, cz], 0.019, dark);
  const lantern = mesh(new THREE.SphereGeometry(0.447, 48, 32), paper.clone(), [lampX, lampY, cz]);
  for (let j = 0; j < 9; j++) {
    mesh(new THREE.TorusGeometry(0.448, 0.0033, 4, 64), gold, [lampX, lampY, cz]).rotation.y = j * Math.PI / 9;
  }
  for (let j = -5; j <= 5; j++) {
    const dy = 0.076 * j;
    mesh(new THREE.TorusGeometry(Math.sqrt(0.448 ** 2 - dy ** 2), 0.0025, 4, 48), gold,
      [lampX, lampY + dy, cz]).rotation.x = Math.PI / 2;
  }
  rod([lampX, 1.586, cz], [lampX, 1.63, cz], 0.107, dark);
  rod([lampX, 1.52, cz], [lampX, 1.586, cz], 0.012, gold);
  w.contact(cx - 0.46, deck, cz, 1.84, 2.08);
  w.contact(cx + 0.73, deck, cz, 1.46, 1.92);
  w.contact(cx - 0.41, 1.054, cz, 0.96, 0.61);
  box([cx - 0.46, 1.02, cz], [1.06, 0.067, 1.32], wood);
  for (const x of [-0.9, -0.02]) for (const z of [-0.56, 0.56]) {
    w.contact(cx + x, deck, cz + z, 0.29, 0.29);
    box([cx + x, 0.68, cz + z], [0.056, 0.64, 0.056], dark);
  }
  // A bound volume and a pair of celadon cups under the pendant.
  box([cx - 0.41, 1.082, cz], [0.56, 0.045, 0.35], ivory);
  for (const y of [1.056, 1.108]) box([cx - 0.41, y, cz], [0.58, 0.006, 0.36], tile);
  box([cx - 0.41, 1.082, cz + 0.179], [0.58, 0.054, 0.009], tile);
  box([cx - 0.54, 1.112, cz], [0.19, 0.002, 0.064], ivory);
  const glaze = w.material(0x87adab, undefined, 0.22);
  for (const offset of [-0.43, 0.43]) {
    const x = cx - 0.67, z = cz + offset;
    w.contact(x, 1.054, z, 0.29, 0.29);
    rod([x, 1.054, z], [x, 1.069, z], 0.079, glaze, 0.098, 24);
    rod([x, 1.069, z], [x, 1.148, z], 0.034, glaze, 0.066, 24);
    rod([x, 1.148, z], [x, 1.149, z], 0.059, dark, 0.059, 24);
  }
  box([cx + 0.73, 0.73, cz], [0.83, 0.084, 1.15], wood);
  box([cx + 0.7, 0.818, cz], [0.74, 0.098, 1.09], ivory);
  box([cx + 1.06, 1.02, cz], [0.115, 0.48, 1.09], ivory).rotation.z = -0.23;
  for (const x of [0.38, 1.08]) for (const z of [-0.51, 0.51]) {
    w.contact(cx + x, deck, cz + z, 0.24, 0.24);
    box([cx + x, 0.69, cz + z], [0.055, 0.66, 0.055], dark);
  }
  glow(lampX, 1.9, cz, 10.2, 4.4);
  glow(3.76, 1.81, cz + 0.82, 2.65, 4.08);
  return lantern;
}
