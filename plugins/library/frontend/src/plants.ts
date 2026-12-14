import * as THREE from "three";

import { contactShadowTexture, randomSource } from "./gallery-materials";

// A frond bends away from the crown. Each leaflet drops toward its tip, with
// a lighter central fold. Batch the whole canopy as one double-sided mesh.
function palm(seed: number) {
  const rand = randomSource(seed);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  function vertex(x: number, y: number, z: number, shade: number) {
    positions.push(x, y, z);
    colors.push(color.r * shade, color.g * shade, color.b * shade);
  }
  for (let i = 0; i < 16; i++) {
    const theta = i * 2.4 + rand() * 0.45;
    const dx = Math.cos(theta), dz = Math.sin(theta);
    const spread = 0.3 + i * 0.042;
    const height = 2.58 - spread * 1.33 + rand() * 0.24;
    const arch = 0.72 * spread;
    const base = 0.45;
    const y = (t: number) => base + height * t + arch * Math.sin(Math.PI * t);
    const r = (t: number) => 0.07 + spread * t * t;
    color.setHex([0x557034, 0x254930, 0x345631, 0x526836][i % 4]);
    for (let j = 0; j <= 30; j++) {
      const t = j / 30;
      const x = r(t) * dx, z = r(t) * dz;
      const k = positions.length / 3;
      vertex(x - 0.009 * dz, y(t), z + 0.009 * dx, 1.55);
      vertex(x + 0.009 * dz, y(t), z - 0.009 * dx, 1);
      if (j < 30) indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    for (let j = 0; j < 19; j++) {
      const t = 0.31 + j * 0.037;
      const length = 0.34 * Math.sin((t - 0.19) * 3.8) * (0.73 + 0.35 * rand()) + 0.046;
      for (const sign of [-1, 1]) {
        const k = positions.length / 3;
        const s = sign * length;
        const mid = t + 0.05;
        const end = t + 0.132;
        const mx = r(mid) * dx - s * dz * 0.48;
        const mz = r(mid) * dz + s * dx * 0.48;
        vertex(r(t) * dx, y(t), r(t) * dz, 0.52);
        vertex(mx - 0.019 * dx, y(mid) - 0.03, mz - 0.019 * dz, 0.91);
        vertex(mx, y(mid), mz, 1.45);
        vertex(mx + 0.019 * dx, y(mid) + 0.011, mz + 0.019 * dz, 0.86);
        vertex(r(end) * dx - s * dz, y(end) - length * 0.64, r(end) * dz + s * dx, 1.1 + rand());
        indices.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 4, k + 2, k + 1, k + 4, k + 3, k + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addPlants(bay: THREE.Group, wall: THREE.Group, modern: boolean) {
  const leaves = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, side: THREE.DoubleSide });
  const ceramic = new THREE.MeshStandardMaterial({ color: modern ? 0xefe8d5 : 0x23504f, roughness: 0.32 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc4995e, metalness: 0.35, roughness: 0.28 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x2a211d });
  const body = new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.19, 0.032], [0.21, 0.04], [0.29, 0.51],
    [0.3, 0.53], [0.3, 0.57], [0.27, 0.57], [0.26, 0.49]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
  const rim = new THREE.TorusGeometry(0.3, 0.009, 6, 32).rotateX(-Math.PI / 2);
  const earth = new THREE.CircleGeometry(0.278, 24).rotateX(-Math.PI / 2);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.43, 1.08).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), depthWrite: false, transparent: true }));
  for (const side of [-1, 1]) {
    const pot = new THREE.Group();
    pot.add(new THREE.Mesh(body, ceramic), new THREE.Mesh(palm(312 + side), leaves));
    for (const y of [0.53, 0.57]) {
      const band = new THREE.Mesh(rim, trim);
      band.position.y = y;
      pot.add(band);
    }
    const surface = new THREE.Mesh(earth, soil);
    surface.position.y = 0.52;
    pot.add(surface);
    const shadow = shade.clone();
    shadow.position.y = 0.01;
    pot.add(shadow);
    pot.position.set(side * 2.35, 0, 0.72);
    wall.add(pot);
    const small = pot.clone();
    small.scale.set(0.61, 0.67, 0.55);
    small.position.set(side * 3.7, 0, -3.94);
    bay.add(small);
  }
}
