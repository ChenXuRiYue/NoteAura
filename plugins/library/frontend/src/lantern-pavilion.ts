import * as THREE from "three";

import { canvasTexture, lampGlows, randomSource } from "./gallery-materials";
import type { PlaceBox } from "./room";

const vermilion = 0x572a22;
const teal = 0x234045;
const gold = 0xb19158;

export function addPavilion(bay: THREE.Group, box: PlaceBox, depth: number, wood: THREE.Texture) {
  // A low causeway above the reflecting pool. The shelves sit on separate piers.
  const boards = new THREE.MeshStandardMaterial({ map: wood, color: 0x8c8278, roughness: 0.53, bumpMap: wood, bumpScale: 0.003 });
  const lights: number[] = [];
  const plank = new THREE.BoxGeometry(2.46, 0.08, depth / 24 - 0.009);

  for (let i = 0; i < 24; i++) {
    const step = new THREE.Mesh(plank.clone(), boards);
    const uv = step.geometry.attributes.uv;
    for (let v = 0; v < uv.count; v++) uv.setY(v, uv.getY(v) * 0.22 + 0.136 * i);
    step.rotation.y = Math.PI * (i % 2);
    step.position.set(0, -0.024, -depth * (i + 0.5) / 24);
    bay.add(step);
  }
  for (const side of [-1, 1]) {
    const x = side * 4;
    box(bay, [0.09, 0.073, depth], [side * 1.24, -0.019, -depth / 2], teal);
    box(bay, [0.014, 0.009, depth], [side * 1.21, 0.018, -depth / 2], gold);
    box(bay, [1.32, 0.22, depth], [x, -0.11, -depth / 2], teal);
    for (const z of [-2.03, -5.82]) {
      // Upturned eaves with rolled tile ends.
      for (let i = -15; i <= 15; i++) {
        const t = i / 15;
        const height = 3.34 + 0.25 * t ** 4;
        const tile = box(bay, [1.32, 0.075, 0.128], [x, height, z + t * 1.68], teal);
        tile.rotation.z = side * 0.29;
        const cap = box(bay, [1.33, 0.051, 0.04], [x, height + 0.048, z + t * 1.68], 0x416062);
        cap.rotation.z = side * 0.29;
        const edging = box(bay, [0.032, 0.023, 0.137], [side * 3.36, height - 0.193, z + t * 1.68], gold);
        edging.rotation.x = -0.58 * t ** 3;
      }
    }
    for (const z of [-0.12, -3.94]) {
      const px = side * 3.82;
      box(bay, [0.28, 3.65, 0.26], [px, 1.825, z], vermilion);
      for (const y of [0.23, 0.32, 2.98, 3.26, 3.61]) {
        box(bay, [0.33, 0.038, 0.31], [px, y, z], gold);
      }
      for (const offset of [-0.098, 0.098]) {
        box(bay, [0.014, 2.62, 0.015], [side * 3.676, 1.65, z + offset], gold);
      }
      box(bay, [0.62, 0.12, 0.29], [side * 3.66, 3.15, z], vermilion);
      box(bay, [0.18, 0.51, 0.17], [side * 3.53, 2.78, z], 0xffc072);
      lights.push(side * 3.53, 2.78, z);
      for (const dz of [-0.081, 0.081]) {
        box(bay, [0.015, 0.51, 0.015], [side * 3.44, 2.78, z + dz], vermilion);
      }
      for (const y of [2.49, 3.06]) box(bay, [0.24, 0.058, 0.24], [side * 3.53, y, z], teal);
    }
    for (const z of [-1.25, -5.25]) {
      const px = side * 1.53;
      box(bay, [0.38, 0.11, 0.38], [px, 0.035, z], teal);
      box(bay, [0.22, 0.29, 0.22], [px, 0.23, z], 0xffc072);
      lights.push(px, 0.25, z);
      for (const y of [0.12, 0.35]) box(bay, [0.235, 0.015, 0.235], [px, y, z], vermilion);
      box(bay, [0.35, 0.027, 0.35], [px, 0.39, z], gold);
      for (let step = 0; step < 5; step++) {
        const size = 0.375 - 0.069 * step;
        box(bay, [size, 0.027, size], [px, 0.415 + step * 0.022, z], teal);
      }
      box(bay, [0.036, 0.075, 0.036], [px, 0.54, z], gold);
      for (const dx of [-0.11, 0.11]) {
        for (const dz of [-0.11, 0.11]) box(bay, [0.018, 0.3, 0.018], [px + dx, 0.23, z + dz], vermilion);
      }
    }
  }
  bay.add(lampGlows(lights, 1.99, 0.67));
}

function paperLantern() {
  const paper = canvasTexture(128, 192, (ctx) => {
    const glow = ctx.createLinearGradient(0, 0, 0, 192);
    glow.addColorStop(0, "#b33116");
    glow.addColorStop(0.13, "#e6501b");
    glow.addColorStop(0.58, "#ff972c");
    glow.addColorStop(0.86, "#ffeb9e");
    glow.addColorStop(1, "#ffbd4e");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 192);
    for (let i = 0; i < 128; i += 16) {
      ctx.fillStyle = "#681c1338";
      ctx.fillRect(i, 0, 1.5, 192);
    }
    const random = randomSource(98);
    for (let i = 0; i < 4600; i++) {
      ctx.fillStyle = i % 2 ? "#59150013" : "#ffd58a20";
      ctx.fillRect(random() * 128, random() * 192, 1.1, 1.8);
    }
    ctx.fillStyle = "#651e19";
    ctx.fillRect(0, 186, 128, 4);
  });
  const profile = [[0.001, -0.37], [0.195, -0.36], [0.21, -0.34], [0.30, 0.18],
    [0.29, 0.29], [0.24, 0.34], [0.001, 0.36]];
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 8);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) geometry.attributes.uv.setY(i, (position.getY(i) + 0.37) / 0.73);
  return new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ map: paper, toneMapped: false, fog: false }), 184);
}

export function addLanterns(scene: THREE.Scene) {
  const random = randomSource(5421);
  const lanterns = paperLantern();
  const halos = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    size: 1.44, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    map: canvasTexture(128, 128, (ctx) => {
      const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      glow.addColorStop(0, "#ff9d5080");
      glow.addColorStop(0.35, "#ff702a36");
      glow.addColorStop(1, "#ff3b0d00");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 128, 128);
    }),
  }));
  const points = new THREE.BufferAttribute(new Float32Array(lanterns.count * 3), 3);
  halos.geometry.setAttribute("position", points);
  const floating = Array.from({ length: lanterns.count }, (_, i) => {
    const x = (random() - 0.5) * 32;
    const z = (random() - 0.5) * 60;
    const height = 1.75 + random() ** 1.4 * 11;
    const y = Math.abs(x) < 4.7 ? Math.max(3.9, height) : height;
    return new THREE.Vector3(x, y + (i % 5) * 0.1, z);
  });
  floating[0].set(-1.88, 3.84, -5.95);
  floating[1].set(2.05, 4.51, -6.48);
  floating[2].set(1.63, 3.84, -8.7);
  const transform = new THREE.Object3D();
  function drift(time: number, cameraZ: number) {
    for (const [i, location] of floating.entries()) {
      // Wrap only outside the camera's far plane so distant sections stay populated.
      const z = location.z + Math.round((cameraZ - location.z) / 60) * 60;
      const phase = i * 7.23 + time * 0.28;
      transform.position.set(location.x + Math.cos(phase) * 0.16, location.y + Math.sin(phase) * 0.34, z);
      transform.rotation.set(0.075 * Math.cos(phase), phase * 0.2, 0.13 * Math.sin(phase));
      transform.scale.setScalar(0.57 + (i % 7) * 0.078);
      transform.updateMatrix();
      lanterns.setMatrixAt(i, transform.matrix);
      points.setXYZ(i, transform.position.x, transform.position.y, z);
    }
    lanterns.instanceMatrix.needsUpdate = points.needsUpdate = true;
  }
  lanterns.frustumCulled = halos.frustumCulled = false;
  scene.add(lanterns, halos);
  drift(0, 0);
  return drift;
}
