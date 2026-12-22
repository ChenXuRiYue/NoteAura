import * as THREE from "three";

import { canvasTexture, randomSource } from "./gallery-materials";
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
  return new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ map: paper, toneMapped: false, fog: false }), 3);
}

export function addLanterns(scene: THREE.Scene) {
  const lanterns = paperLantern();
  const halos = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    size: 1.72, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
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
  const floating = [
    new THREE.Vector3(9.2, 6.25, -15), new THREE.Vector3(12.8, 7.68, -20), new THREE.Vector3(12.4, 6.4, -21),
  ];
  const transform = new THREE.Object3D();
  function drift(time: number) {
    for (const [i, location] of floating.entries()) {
      const z = location.z;
      const phase = i * 7.23 + time * 0.28;
      transform.position.set(location.x + Math.cos(phase) * 0.16, location.y + Math.sin(phase) * 0.34, z);
      transform.rotation.set(0.075 * Math.cos(phase), phase * 0.2, 0.13 * Math.sin(phase));
      transform.scale.setScalar(0.45 + i * 0.035);
      transform.updateMatrix();
      lanterns.setMatrixAt(i, transform.matrix);
      points.setXYZ(i, transform.position.x, transform.position.y, z);
    }
    lanterns.instanceMatrix.needsUpdate = points.needsUpdate = true;
  }
  lanterns.frustumCulled = halos.frustumCulled = false;
  scene.add(lanterns, halos);
  drift(0);
  return drift;
}
