import * as THREE from "three";

import type { Workshop } from "./garden";
import { canvasTexture, lampGlows, randomSource } from "./gallery-materials";
import { readingBay } from "./places";
import type { Textures } from "./lighting";

// The east reading bay steps back from the water. Its base also supports the
// final bookcase, which extends past the stone path when seen from the bridge.
function buildStudyShell({ box, rod, dark, wood, ink, stone, wall, tile, ridge, mesh }: Workshop) {
  const { east, rail } = readingBay;
  const west = -4.33;
  const center = (east + west) / 2;
  const span = east - west;
  box([center, -0.25, 6.94], [span + 0.4, 0.40, 2.10], ink);
  box([2.47, -0.25, (readingBay.front + 5.91) / 2], [2.10, 0.40, 5.91 - readingBay.front], ink);
  for (let i = 0; i < 31; i++) {
    const x = 1.42 + (i - 22.5) * 0.255;
    const front = i < 23 ? 5.91 : readingBay.front;
    box([x, -0.044, (7.99 + front) / 2], [0.252, 0.088, 7.99 - front], wood);
  }
  box([center, 1.70, 7.86], [span + 0.28, 3.4, 0.14], wall);
  box([west, 1.70, 4], [0.14, 3.4, 7.86], wall);
  box([center, 3.53, 5.27], [span + 0.44, 0.15, 5.46], dark);
  for (let i = 0; i < 31; i++) {
    const x = -4.27 + i * 0.25;
    box([x, 3.39, 5.22], [0.092, 0.15, 5.44], wood);
    const lift = THREE.MathUtils.clamp(x * 0.15, -0.16, 0.155);
    box([x, 3.45 + lift, 2.34], [0.255, 0.07, 1.82], dark).rotation.x = -0.46;
    box([x, 3.35 + lift, 2.36], [0.083, 0.16, 1.84], wood).rotation.x = -0.46;
  }
  for (const z of [2.64, 7.74]) {
    box([center, 3.16, z], [span + 0.42, 0.31, 0.24], wood);
    box([center, 2.99, z], [span + 0.49, 0.056, 0.28], dark);
  }
  for (const [x, z] of [[-1.51, 2.64], [east, 3.28], [east, rail], [east, 7.74], [west, 2.64]]) {
    box([x, 1.55, z], [0.224, 3.1, 0.224], wood);
    box([x, -0.1, z], [0.35, 0.73, 0.35], ink);
    box([x, 0.28, z], [0.31, 0.05, 0.31], stone);
    for (let j = 0; j < 3; j++) {
      box([x, 2.75 + j * 0.09, z], [0.31 + j * 0.19, 0.092, 0.26], wood);
    }
  }
  box([east, 3.14, 5.19], [0.24, 0.34, 5.52], wood);
  for (const y of [0.15, 0.51, 0.78]) {
    box([east, y, 6.41], [0.095, 0.067, 2.64], wood);
    box([2.46, y, rail], [1.72, 0.067, 0.095], wood);
  }
  for (let i = 0; i < 10; i++) {
    box([east, 0.44, 5.21 + i * 0.257], [0.042, 0.65, 0.042], dark);
    if (i < 7) box([1.63 + i * 0.246, 0.44, rail], [0.042, 0.65, 0.042], dark);
  }
  // Keep the tiles above the sloping timber soffit even at the high east corner.
  const gable = new THREE.Shape();
  gable.moveTo(1.93, 3.53);
  gable.lineTo(8.55, 3.53);
  gable.lineTo(5.24, 4.82);
  for (const x of [east, west]) {
    mesh(new THREE.ExtrudeGeometry(gable, { depth: 0.11, bevelEnabled: false }), wall, [x, 0, 0])
      .rotation.y = -Math.PI / 2;
    box([x, 3.52, 5.24], [0.19, 0.14, 6.64], dark);
    box([x, 4.12, 5.24], [0.19, 1.24, 0.13], dark);
  }
  for (const side of [-1, 1]) {
    const rise = 1.39, run = 3.69;
    const z = 5.24 + side * run;
    box([center, 4.20, 5.24 + side * run / 2], [span + 1.04, 0.13, Math.hypot(run, rise)], tile)
      .rotation.x = side * Math.atan2(rise, run);
    for (let j = 0; j <= 66; j++) {
      const x = center + (j / 66 - 0.5) * (span + 1.04);
      rod([x, 4.97, 5.24], [x, 3.57, z], j % 66 === 0 ? 0.098 : 0.044, ridge);
    }
  }
  box([center, 5.04, 5.24], [span + 1.24, 0.17, 0.21], tile);
  for (const x of [east + 0.56, west - 0.56]) {
    rod([x, 5.04, 5.24], [x, 5.33, 5.24], 0.117, ridge, 0.046);
  }
}

export function furnishStudy(w: Workshop, textures: Textures) {
  const { box, rod, mesh, garden, wood, dark, gold, ink, tile, paper, material, glow } = w;
  buildStudyShell(w);
  w.contact(-1.30, 0.005, 3.81, 3.45, 1.97, -0.24);
  w.contact(-0.485, 0.852, 3.96, 1.06, 0.70, 0.45);
  w.contact(-1.12, 0.852, 3.42, 0.73, 0.48);
  w.contact(-1.32, 0.852, 3.63, 0.49, 0.49);
  for (const x of [-2.5, -0.25]) for (const z of [3.47, 4.02]) {
    box([x, 0.38, z], [0.092, 0.76, 0.092], dark);
  }
  // Rotate the writing surface towards the chair. Keep the book, brush and lamp
  // independently positioned so they stay on their world-space memory anchors.
  for (const [width, depth, y, height, mat] of [
    [2.85, 1.34, 0.812, 0.079, wood], [2.79, 1.3, 0.758, 0.029, dark],
    [2.68, 1.21, 0.708, 0.075, wood],
  ] as const) box([-1.36, y, 3.78], [width, height, depth], mat).rotation.y = -0.24;
  for (let j = 0; j <= 4; j++) {
    const x = -0.77 + j * 0.2;
    rod([x, 0, 4.77], [x, 1.018 + (x + 0.77) * 0.067, 4.77], 0.016, wood);
  }
  rod([-0.81, 1.015, 4.77], [0.07, 1.074, 4.77], 0.023, dark, 0.023, 20);
  box([-0.37, 0.44, 4.59], [0.86, 0.08, 0.42], wood);

  const edges = material(0xc6a877, textures.wall);
  for (let i = 0; i < 3; i++) {
    const y = 0.883 + 0.06 * i;
    const x = -1.12 + 0.02 * i;
    box([x, y, 3.42], [0.426, 0.053, 0.287], edges);
    for (const dy of [-0.027, 0.027]) box([x, y + dy, 3.42], [0.44, 0.006, 0.3], tile);
    box([x, y, 3.566], [0.44, 0.056, 0.011], tile);
    for (const offset of [-0.18, -0.15, 0.15, 0.18]) {
      box([x + offset, y, 3.57], [0.003, 0.062, 0.009], gold);
      box([x + offset, y + 0.032, 3.42], [0.003, 0.002, 0.3], gold);
    }
  }
  // A curved stack of sewn pages with a deep gutter and fine printed columns.
  const pages = canvasTexture(512, 512, (ctx) => {
    const random = randomSource(597);
    ctx.fillStyle = "#eedcbd";
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = "#60452938";
    for (let x = 41; x < 488; x += 32) for (let y = 44; y < 470; y += 24) {
      if (random() < 0.15) continue;
      for (let i = 0; i < 7; i++) ctx.fillRect(x + random() * 12, y + random() * 14, random() * 7, 1.6);
    }
    ctx.strokeStyle = "#7c452540";
    ctx.strokeRect(24, 27, 464, 458);
  });
  const text = new THREE.MeshStandardMaterial({ map: pages, roughness: 0.95, side: THREE.DoubleSide });
  // All page layers receive the crane's shadow. Their millimetre spacing is
  // below the shadow map resolution, so only the cover casts onto the desk.
  text.userData.skipShadowCast = true;
  const cover = box([-0.485, 0.857, 3.96], [0.755, 0.011, 0.501], dark);
  cover.rotation.y = 0.45;
  box([-0.485, 0.866, 3.96], [0.718, 0.009, 0.484], edges).rotation.y = 0.45;
  const leaf = material(0xe1c7a2);
  leaf.side = THREE.DoubleSide;
  leaf.userData.skipShadowCast = true;
  const thinEdge = edges.clone();
  thinEdge.side = THREE.DoubleSide;
  thinEdge.userData.skipShadowCast = true;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const sheet = new THREE.PlaneGeometry(0.36, 0.49, 18, 1).rotateX(-Math.PI / 2);
      const pos = sheet.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const t = (pos.getX(j) + 0.18) / 0.36;
        pos.setX(j, side * t * (0.37 - i * 0.002));
        pos.setY(j, (0.022 * (1 - Math.exp(-10 * t)) - 0.014 * t) * i / 8 + i * 0.005);
      }
      sheet.computeVertexNormals();
      mesh(sheet, i === 8 ? text : i % 2 ? leaf : thinEdge, [-0.485, 0.864, 3.96]).rotation.y = 0.45;
    }
  }
  rod([-0.47, 0.909, 3.52], [-0.05, 0.878, 3.76], 0.012, dark, 0.009);
  rod([-0.49, 0.911, 3.5], [-0.44, 0.907, 3.55], 0.016, gold);
  rod([-0.49, 0.911, 3.5], [-0.57, 0.92, 3.423], 0.02, edges, 0.001);
  for (let i = 0; i < 3; i++) {
    mesh(new THREE.SphereGeometry(0.035, 12, 8), ink, [-0.39 + i * 0.034, 0.864, 3.62 - 0.03 * i]);
  }

  const x = -1.32, z = 3.63;
  const profile = [[0, -0.208], [0.086, -0.2], [0.134, -0.164], [0.145, -0.119],
    [0.145, 0.12], [0.134, 0.166], [0.086, 0.20], [0, 0.208]];
  mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 40), paper, [x, 1.276, z]);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const curve = profile.map(([r, h]) => new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r));
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve), 20, 0.006, 5), dark, [x, 1.276, z]);
  }
  for (const [y, r, height] of [[0.851, 0.146, 0.027], [0.876, 0.113, 0.014], [0.89, 0.029, 0.19],
    [1.05, 0.094, 0.034], [1.47, 0.094, 0.029]]) {
    rod([x, y, z], [x, y + height, z], r, dark, r, 28);
  }
  garden.add(lampGlows([x + 0.12, 1.27, z + 0.12], 1.24, 0.35));
  const lamp = glow(x + 0.20, 1.371, z + 0.17, 2.45, 2.8);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(512, 512);
  lamp.shadow.camera.near = 0.05;
  lamp.shadow.camera.far = 3;
  lamp.shadow.bias = -0.00035;
  lamp.shadow.normalBias = 0.002;
  lamp.shadow.camera.updateProjectionMatrix();
  glow(-1.3, 2.4, 5.3, 2.95, 5.7);
}
