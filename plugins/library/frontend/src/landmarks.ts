import * as THREE from "three";

import { randomSource } from "./gallery-materials";
import type { Textures } from "./lighting";
import { bakeArchitecture } from "./room";

export function addCrane(scene: THREE.Scene) {
  const geometry = new THREE.BufferGeometry();
  const facets: number[] = [];
  for (const s of [-1, 1]) {
    const tip = [-0.055, 0.163, s * 0.174];
    const fold = [-0.055, 0.065, s * 0.058];
    const base = [0, 0, s * 0.031];
    const breast = [0.071, 0.074, 0];
    const tail = [-0.086, 0.072, 0];
    const back = [-0.016, 0.088, 0];
    const neck = [0.112, 0.203, 0];
    const cheek = [0.113, 0.18, s * 0.009];
    facets.push(...breast, ...base, ...tip, ...tip, ...base, ...fold,
      ...tip, ...fold, ...tail, ...tail, ...base, ...fold,
      ...back, ...tail, ...tip, ...back, ...tip, ...breast,
      ...tail, ...base, -0.186, 0.177, 0,
      ...breast, ...base, ...neck, ...neck, ...breast, ...cheek,
      ...cheek, ...neck, 0.173, 0.169, 0);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(facets, 3));
  geometry.computeVertexNormals();
  const crane = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xe01610, emissive: 0x490301, flatShading: true, side: THREE.DoubleSide,
  }));
  crane.rotation.y = 0.07;
  crane.scale.set(0.64, 0.95, 0.58);
  crane.position.set(-0.49, 0.911, 3.98);
  scene.add(crane);
  return crane;
}

export function addGinkgo(scene: THREE.Scene, textures: Textures) {
  const tree = new THREE.Group();
  const random = randomSource(121);
  const bark = new THREE.MeshStandardMaterial({ color: 0x706451, map: textures.wood,
    bumpMap: textures.wood, bumpScale: 0.032, roughness: 0.98 });
  const crowns: THREE.Vector3[] = [];
  function limb(points: THREE.Vector3[], radius: number, end: number) {
    const curve = new THREE.CatmullRomCurve3(points);
    const steps = points.length * 3;
    const tube = new THREE.TubeGeometry(curve, steps, radius, 8);
    const pos = tube.attributes.position;
    const vertex = new THREE.Vector3();
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, center = curve.getPointAt(t);
      for (let k = 0; k <= 8; k++) {
        const i = j * 9 + k;
        vertex.fromBufferAttribute(pos, i).sub(center).multiplyScalar(
          (1 - t + t * end / radius) * (1 + 0.14 * Math.sin(k * Math.PI * 0.75 + t * 4)));
        vertex.add(center);
        pos.setXYZ(i, vertex.x, vertex.y, vertex.z);
      }
    }
    const uv = tube.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.27, uv.getY(i) * 3);
    tube.computeVertexNormals();
    tree.add(new THREE.Mesh(tube, bark));
  }
  function branch(from: THREE.Vector3, angle: number, length: number, radius: number, level: number) {
    const to = from.clone().add(new THREE.Vector3(Math.cos(angle) * length,
      length * (random() * 0.78 + 0.16), Math.sin(angle) * length));
    const mid = from.clone().lerp(to, 0.46);
    mid.y += length * (random() - 0.6) * 0.55;
    mid.x += length * (random() - 0.5) * 0.34;
    limb([from, mid, to], radius, radius * 0.41);
    if (level === 0) {
      crowns.push(to, mid);
      return;
    }
    for (const s of [-1, 1]) branch(to, angle + s * (0.27 + random()), length * 0.65, radius * 0.49, level - 1);
  }
  const base = new THREE.Vector3(-2.92, -0.09, -2.6);
  const fork = new THREE.Vector3(-2.58, 1.23, -2.72);
  limb([base, new THREE.Vector3(-2.76, 0.34, -2.6), new THREE.Vector3(-2.81, 0.84, -2.72), fork],
    0.324, 0.154);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    limb([new THREE.Vector3(-2.76, 0.44, -2.6), base.clone().add(new THREE.Vector3(0.29 * Math.cos(a),
      0.19, 0.29 * Math.sin(a))), base.clone().add(new THREE.Vector3(0.76 * Math.cos(a), 0, 0.76 * Math.sin(a)))],
      0.134, 0.042);
    branch(fork.clone().addScalar(-random() * 0.26), a, 0.66 + random() * 0.52, 0.078, 3);
  }
  branch(fork, 0.23, 0.96, 0.069, 3);
  branch(fork.clone().setY(1.13), -0.51, 1.16, 0.067, 3);
  const top = new THREE.Vector3(-2.8, 1.94, -2.86);
  limb([fork, new THREE.Vector3(-2.66, 1.72, -2.6), top], 0.114, 0.068);
  for (let i = 0; i < 6; i++) branch(top, i * 1.18, 0.46 + random() * 0.31, 0.054, 2);
  branch(fork, 2.26, 0.72, 0.059, 3);
  // A second branch overhangs the study eaves and casts shadows on the plaster.
  limb([new THREE.Vector3(-2.73, 0, 0.43), new THREE.Vector3(-2.67, 1.99, 0.58),
    new THREE.Vector3(-1.72, 2.51, 1.34)], 0.164, 0.052);
  for (const a of [-0.55, 0.15, 0.74, -0.18]) {
    branch(new THREE.Vector3(-1.72, 2.51, 1.34), a, 0.66, 0.049, 2);
  }
  for (let i = 0; i < 14; i++) {
    const a = 2.4 * i;
    const drape = new THREE.Vector3(-2.35 + 1.32 * Math.cos(a), 1.55 + random() * 0.53, -2.73 + Math.sin(a));
    limb([fork, drape.clone().lerp(fork, 0.48).setY(1.65), drape], 0.027, 0.006);
    crowns.push(drape, drape.clone().setY(drape.y - 0.16), drape.clone().setY(drape.y - 0.07));
  }
  bakeArchitecture(tree);
  const trunk = tree.children[0];
  const fan = new THREE.Shape();
  fan.moveTo(0, -1);
  fan.lineTo(-0.82, 0.36);
  fan.quadraticCurveTo(-0.69, 0.91, -0.12, 1);
  fan.lineTo(0, 0.67);
  fan.lineTo(0.12, 1);
  fan.quadraticCurveTo(0.69, 0.91, 0.82, 0.36);
  const leaves = new THREE.InstancedMesh(new THREE.ShapeGeometry(fan, 2),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x652902 }), 23300);
  const transform = new THREE.Object3D();
  const colour = new THREE.Color();
  for (let i = 0; i < leaves.count; i++) {
    const fallen = i < 520;
    const center = crowns[i % crowns.length];
    if (fallen) transform.position.set(-2.78 + random() * 2.68, 0.008, random() * 7.8 - 5.6);
    else transform.position.set(center.x + random() * 0.52 - 0.26, center.y + random() * 0.36 - 0.19,
      center.z + random() * 0.58 - 0.29);
    transform.rotation.set(fallen ? -Math.PI / 2 : random() * Math.PI, fallen ? 0 : random() * Math.PI, random() * 6);
    transform.scale.setScalar(fallen ? 0.032 : 0.018 + random() * 0.032);
    transform.updateMatrix();
    leaves.setMatrixAt(i, transform.matrix);
    leaves.setColorAt(i, colour.setHSL(0.065 + random() * 0.054, 0.96, 0.34 + random() * 0.24));
  }
  leaves.castShadow = true;
  tree.add(leaves);
  const uplight = new THREE.PointLight(0xffb852, 4.2, 5.4);
  uplight.position.set(-1.85, 1.04, -1.78);
  tree.add(uplight);
  scene.add(tree);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial());
  canopy.visible = false;
  canopy.position.set(-2.45, 2.39, -2.72);
  canopy.scale.set(1.64, 0.81, 1.6);
  tree.add(canopy);
  return [trunk, canopy];
}
