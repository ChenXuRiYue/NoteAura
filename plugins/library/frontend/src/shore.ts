import * as THREE from "three";

import type { Workshop } from "./garden";
import { graniteTexture, randomSource } from "./gallery-materials";
import type { Textures } from "./lighting";
import { pavilion } from "./places";

export function plantBanks({ garden, mesh, material, rod, dark }: Workshop, textures: Textures) {
  const random = randomSource(947);
  const granite = graniteTexture();
  const stones = [0x959385, 0xa09e95, 0x71787a].map((color) => material(color, granite));
  const moss = material(0x47502d, textures.wall);
  const grass: number[] = [];
  const colors: number[] = [];
  const root = new THREE.Color(0x192516);
  const tip = new THREE.Color();
  function reeds(x: number, z: number, size: number) {
    for (let j = 0; j < 36; j++) {
      const a = random() * Math.PI * 2, h = size * (0.31 + random());
      const dx = Math.cos(a), dz = Math.sin(a);
      const width = size * 0.046;
      tip.setHSL(0.157 + random() * 0.1, 0.35 + random() * 0.34, 0.19 + random() * 0.21);
      const reach = 0.24 + random() * 0.83;
      function point(t: number, w: number) {
        const r = h * (0.08 + t * t * reach);
        grass.push(x + dx * r + dz * w, h * (1.76 * t - reach * t * t * 1.42) - 0.018, z + dz * r - dx * w);
        colors.push(...root.clone().lerp(tip, t).toArray());
      }
      point(0, -width); point(0, width); point(0.54, width * 0.5);
      point(0, -width); point(0.54, width * 0.5); point(0.54, -width * 0.5);
      point(0.54, -width * 0.5); point(0.54, width * 0.5); point(1, 0);
    }
  }
  function bank(x: number, z: number, scale: number) {
    const radius = scale * (0.14 + random() * 0.24);
    const rock = new THREE.DodecahedronGeometry(1, 3);
    const p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.13 * Math.sin(p.getX(i) * 5) * Math.cos(p.getY(i) * 6 + p.getZ(i) * 4);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    // Preserve the rounded normals of the base rock under the small displacements.
    const part = mesh(rock, stones[Math.floor(random() * 3)], [x, -0.076, z]);
    part.scale.set(radius, radius * (0.64 + random() * 0.66), radius * 1.17);
    part.rotation.y = random() * 6;
    const foot = mesh(new THREE.SphereGeometry(1, 9, 5), moss, [x, -0.032, z]);
    foot.scale.set(radius * 1.36, 0.08, radius * 1.43);
    reeds(x - 0.15, z + radius, 0.09 + random() * 0.27);
  }
  for (let j = 0; j < 42; j++) {
    const z = j * 0.239 - 4.65;
    bank(Math.min(1.44, 0.51 + Math.max(z, 0) * 0.32), z, 0.95);
  }
  for (let j = 0; j < 18; j++) {
    bank(-4.1 + j * 0.257, -6.58, 1.2);
    bank(pavilion.x + 2.17, pavilion.z + j * 0.27 - 2.16, 1.47);
    if (j < 4 || j > 13) bank(pavilion.x + j * 0.26 - 2.18, pavilion.z + 2.17, 1.36);
  }
  for (const x of [-2.48, -0.33]) {
    for (let j = 0; j < 20; j++) bank(x + random() * 0.39 - 0.19, 1.15 - j * 0.32, 0.89);
  }
  const leaves = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 5),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 5400);
  const transform = new THREE.Object3D();
  let count = 0;
  for (const [x, z, h] of [[0.83, 1.67, 0.49], [1.32, 3.92, 0.51], [-2.58, 0.82, 0.94],
    [-0.15, -6.17, 2.21], [11.97, -8.94, 2.61], [6.74, -8.12, 1.62]]) {
    if (z < -7) {
      for (let j = 0; j < 9; j++) bank(x + Math.sin(j * 2.4) * 0.43, z + Math.cos(j * 2.4) * 0.41, 1.86);
      bank(x, z, 2.23);
    }
    for (let j = 0; j < 15; j++) {
      const a = j * 2.4, r = (random() * 0.36 + 0.15) * h;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, py = h * (random() * 0.55 + 0.4);
      rod([x, 0, z], [x + (px - x) * 0.29, py * 0.6, z + (pz - z) * 0.29], 0.026 * h, dark, 0.011 * h);
      rod([x + (px - x) * 0.29, py * 0.6, z + (pz - z) * 0.29], [px, py, pz], 0.011 * h, dark, 0.003);
      for (let i = 0; i < 60; i++) {
        transform.position.set(px + (random() - 0.5) * h * 0.36, py + (random() - 0.5) * h * 0.21,
          pz + (random() - 0.5) * h * 0.35);
        transform.rotation.set(random() * 3, random() * 3, random() * 6);
        transform.scale.set(0.032 * h, 0.016 * h, 1);
        transform.updateMatrix();
        leaves.setMatrixAt(count, transform.matrix);
        leaves.setColorAt(count++, tip.setHSL(0.17 + random() * 0.11, 0.43, 0.11 + random() * 0.21));
      }
    }
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute("position", new THREE.Float32BufferAttribute(grass, 3));
  blades.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  blades.computeVertexNormals();
  garden.add(new THREE.Mesh(blades, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true })));
  garden.add(leaves);
}
