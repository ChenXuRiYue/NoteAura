import * as THREE from "three";

import { canvasTexture, contactShadowTexture, lampGlows, randomSource } from "./gallery-materials";
import type { Textures } from "./lighting";
import { addCrane, addGinkgo } from "./landmarks";
import { gate, pavilion } from "./places";
import { bakeArchitecture } from "./room";
import { furnishStudy } from "./study";
import { buildPavilion } from "./pavilion";
import { plantBanks } from "./shore";

export type XYZ = [number, number, number];

function makeWorkshop(scene: THREE.Scene, textures: Textures) {
  const garden = new THREE.Group();
  scene.add(garden);
  const material = (color: number, map?: THREE.Texture, roughness = 0.8) =>
    new THREE.MeshStandardMaterial({ color, map: map ?? null, roughness,
      bumpMap: map ?? null, bumpScale: map === textures.wood ? 0.003 : 0.011 });
  const wood = material(0xb98b66, textures.wood, 0.43);
  const dark = material(0x71503a, textures.wood, 0.53);
  const tile = material(0x273542);
  const ridge = material(0x475663);
  const wall = material(0xfff4e8, textures.wall);
  const stone = material(0xb5b2af, textures.wall);
  const ink = material(0x72757c, textures.wall);
  const gold = material(0xcf9055, undefined, 0.32);
  const ivory = material(0xebcea2, textures.wall);
  const silk = canvasTexture(512, 256, (ctx) => {
    const random = randomSource(26);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    for (const [i, color] of ["#bd6327", "#ffba59", "#ffdf99", "#ffbb58", "#bd6327"].entries()) {
      g.addColorStop(i / 4, color);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 8500; i++) {
      ctx.strokeStyle = i % 2 ? "#85300e1a" : "#fffde239";
      ctx.beginPath();
      const x = random() * 512, y = random() * 256;
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 14 - 7, y + random() * 14 - 7);
      ctx.stroke();
    }
  });
  const paper = new THREE.MeshBasicMaterial({ map: silk, toneMapped: false });

  function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, pos: XYZ) {
    const part = new THREE.Mesh(geometry, mat);
    part.position.set(...pos);
    garden.add(part);
    return part;
  }
  const cube = new THREE.BoxGeometry();
  function box(pos: XYZ, size: XYZ, mat: THREE.Material) {
    const textured = mat instanceof THREE.MeshStandardMaterial && mat.map;
    const geometry = textured ? cube.clone() : cube;
    if (textured) {
      const uv = geometry.attributes.uv;
      const vertical = size[1] > size[0] && size[1] > size[2];
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 8);
        const u = uv.getX(i) * (face === 0 ? size[2] : size[0]);
        const v = uv.getY(i) * (face === 1 ? size[2] : size[1]);
        uv.setXY(i, (vertical ? v : u) * 0.6 + pos[0], (vertical ? u : v) + pos[1] + pos[2]);
      }
    }
    const part = mesh(geometry, mat, pos);
    part.scale.set(...size);
    return part;
  }
  function rod(a: XYZ, b: XYZ, r: number, mat: THREE.Material, top = r, segments = 10) {
    const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const part = mesh(new THREE.CylinderGeometry(top, r, dir.length(), segments), mat, a);
    part.position.addScaledVector(dir, 0.5);
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return part;
  }
  function glow(x: number, y: number, z: number, intensity: number, distance: number) {
    const light = new THREE.PointLight(0xffab5e, intensity, distance);
    light.position.set(x, y, z);
    scene.add(light);
    return light;
  }
  const shadows: THREE.Matrix4[] = [];
  function contact(x: number, y: number, z: number, width: number, depth: number, angle = 0) {
    const footprint = new THREE.Matrix4().makeRotationY(angle);
    footprint.scale(new THREE.Vector3(width, 1, depth));
    shadows.push(footprint.setPosition(x, y + 0.0015, z));
  }
  function finishShadows() {
    const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry().rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: contactShadowTexture(), transparent: true, opacity: 0.85, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1,
      }), shadows.length);
    shadows.forEach((matrix, i) => shade.setMatrixAt(i, matrix));
    scene.add(shade);
  }
  return { contact, finishShadows, garden, material, wood, dark, tile, ridge, wall, stone, ink, gold, ivory, paper, mesh, box, rod, glow };
}

export type Workshop = ReturnType<typeof makeWorkshop>;

function buildGate({ box, rod, mesh, ink, wall, tile, ridge, stone }: Workshop) {
  const { x, y, radius, halfPassage } = gate;
  const arch = new THREE.Shape();
  const a = Math.acos(halfPassage / radius);
  arch.moveTo(-4.35, -0.2);
  arch.lineTo(-4.35, 2.63);
  arch.lineTo(0.52, 2.63);
  arch.lineTo(0.52, -0.2);
  arch.lineTo(x + halfPassage, -0.2);
  arch.absarc(x, y, radius, -a, Math.PI + a, false);
  arch.lineTo(x - halfPassage, -0.2);
  mesh(new THREE.ExtrudeGeometry(arch, { depth: 0.22, bevelEnabled: false, curveSegments: 56 }), wall, [0, 0, -0.11]);
  const foot = y - Math.sin(a) * radius;
  for (const z of [-0.125, 0.125]) {
    const ring = new THREE.RingGeometry(radius, radius + 0.105, 96, 1, -a, Math.PI + a * 2);
    if (z < 0) ring.rotateY(Math.PI);
    mesh(ring, ink, [x, y, z]);
    for (const s of [-1, 1]) {
      box([x + s * (halfPassage + 0.05), foot / 2, z], [0.103, foot, 0.05], ink);
      for (let j = 0; j < (s === 1 ? 3 : 5); j++) {
        box([x + s * (1 + j * 0.384), 0.118, z], [0.378, 0.236, 0.08], stone);
      }
    }
  }
  for (let i = 0; i <= 46; i++) {
    const t = i / 23 - 1;
    const px = -1.9 + t * 2.55;
    const py = 2.66 + 0.26 * t ** 4;
    box([px, (py + 2.54) / 2, 0], [0.113, py - 2.54, 0.211], wall);
    for (const s of [-1, 1]) {
      box([px, py, s * 0.2], [0.124, 0.072, 0.48], tile).rotation.x = s * 0.4;
      rod([px, py + 0.14, 0], [px, py - 0.045, s * 0.44], 0.042, ridge);
      rod([px, py - 0.045, s * 0.44], [px, py - 0.052, s * 0.453], 0.029, tile);
    }
    box([px, py + 0.18, 0], [0.13, 0.125, 0.16], tile);
    box([px, py + 0.26, 0], [0.13, 0.032, 0.19], ridge);
  }
}

export function buildGarden(scene: THREE.Scene, textures: Textures) {
  const workshop = makeWorkshop(scene, textures);
  const { box, stone, ink, garden, material, glow } = workshop;
  const random = randomSource(215);
  const slabs = [stone, material(0x948f87, textures.wall), material(0xcac2b4, textures.wall)];
  for (let j = 0; j < 24; j++) {
    const z = 5.65 - j * 0.52;
    const edge = Math.min(1.42, 0.46 + 0.29 * Math.max(0, z));
    box([(edge - 4.26) / 2, -0.24, z], [edge + 4.26, 0.45, 0.521], ink);
    let x = -4.25;
    while (x < edge - 0.02) {
      const width = Math.min(0.62 + random() * 0.62, edge - x);
      box([x + width / 2, -0.04 + random() * 0.006, z], [width - 0.011, 0.08, 0.508],
        slabs[Math.floor(random() * slabs.length)]).rotation.y = random() * 0.01 - 0.005;
      x += width;
    }
  }
  buildGate(workshop);
  glow(-0.95, 1.94, 1.54, 2.32, 3.8);
  furnishStudy(workshop, textures);
  const lantern = buildPavilion(workshop);
  plantBanks(workshop, textures);
  bakeArchitecture(garden);
  workshop.finishShadows();
  scene.add(lampGlows([pavilion.lampX, 2.06, pavilion.z + 0.51], 3.8, 0.34));
  return { lantern: [lantern], crane: [addCrane(scene)], tree: addGinkgo(scene, textures) };
}
