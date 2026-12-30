import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { pavilion, places, route, type Place } from "../../plugins/library/frontend/src/places";
import { tokens, type Token } from "./experience";

export const closeViews = {
  crane: { eye: [0.03, 1.32, 4.87], look: [-0.38, 1.02, 3.97] },
  tree: { eye: [-1.51, 1.47, 0.05], look: [-2.37, 1.29, -2.32] },
  lantern: { eye: [6.2, 1.7, pavilion.z], look: [pavilion.lampX, 1.76, pavilion.z] },
} as const;

// Size the miniature props for the viewing distance at each stop.
const anchors = {
  crane: { center: [-0.47, 1.1, 3.98], item: [-0.285, 1.064, 3.981], size: 0.19, angle: 0.25 },
  tree: { center: [-2.48, 1.61, -2.6], item: [-2.35, 1.24, -2.18], size: 0.43, angle: 0.36 },
  lantern: { center: [pavilion.lampX, 2.04, pavilion.z], item: [pavilion.lampX, 1.26, pavilion.z], size: 0.47, angle: -Math.PI / 2 },
} as const;

function makeProp(token: Token) {
  const prop = new THREE.Group();
  function part(geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.17, roughness: 0.53,
    }));
    mesh.position.set(x, y, z);
    prop.add(mesh);
    return mesh;
  }
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number) =>
    part(new RoundedBoxGeometry(w, h, d, 2, 0.028), color, x, y, z);
  const brass = 0xf8be58;
  const jade = 0x168d88;
  const paper = 0xfff0b5;
  if (token === "pencil") {
    const wood = (r1: number, r2: number, length: number, color: number, x: number) => {
      part(new THREE.CylinderGeometry(r1, r2, length, 6), color, x, 0, 0).rotation.z = -Math.PI / 2;
    };
    wood(0.075, 0.075, 0.94, jade, -0.03);
    wood(0.08, 0.08, 0.11, brass, -0.46);
    wood(0.071, 0.071, 0.1, 0xe2594d, -0.56);
    wood(0.02, 0.075, 0.15, paper, 0.515);
    wood(0, 0.02, 0.055, 0x192330, 0.618);
    prop.rotation.z = -0.22;
  } else if (token === "book") {
    for (const sign of [-1, 1]) {
      const leaf = box(0.49, 0.62, 0.105, 0xbb3533, sign * 0.245, 0, 0);
      leaf.rotation.y = -sign * 0.16;
      box(0.455, 0.556, 0.1, paper, sign * 0.228, 0, 0.055).rotation.y = -sign * 0.16;
      for (let i = 0; i < 4; i++) {
        box(0.27, 0.016, 0.015, 0x955a31, sign * 0.22, 0.13 - i * 0.08, 0.107).rotation.y = -sign * 0.16;
      }
    }
    box(0.066, 0.3, 0.015, 0xc5251e, 0.09, -0.245, 0.096);
    prop.rotation.x = -0.16;
  } else if (token === "camera") {
    box(0.96, 0.62, 0.32, 0x193439, 0, 0, 0);
    box(0.97, 0.13, 0.34, brass, 0, 0.246, 0);
    box(0.23, 0.17, 0.27, 0x384546, 0, 0.335, 0);
    box(0.14, 0.07, 0.13, 0xcb3425, -0.31, 0.33, 0.03);
    for (const [r, z, color] of [[0.246, 0.18, brass], [0.208, 0.24, 0x172931], [0.14, 0.30, 0x31727b]]) {
      part(new THREE.CylinderGeometry(r, r, 0.1, 32), color, 0, -0.04, z).rotation.x = Math.PI / 2;
    }
    box(0.087, 0.055, 0.025, paper, -0.05, 0.017, 0.355);
    prop.rotation.y = -0.2;
  } else {
    box(0.035, 1, 0.035, 0xf3d579, 0, -0.04, 0);
    for (const sign of [-1, 1]) for (let i = 0; i < 5; i++) {
      const length = 0.26 - Math.abs(i - 1) * 0.043;
      const leaf = part(new THREE.SphereGeometry(1, 14, 10), i % 2 ? 0x7ec451 : 0x54af5d,
        sign * length * 0.8, i * 0.155 - 0.24, 0);
      leaf.scale.set(length, 0.073, 0.05);
      leaf.rotation.z = sign * 0.52;
    }
    prop.rotation.z = -0.36;
  }
  return prop;
}

export function createLayer(markers: Map<Place, HTMLButtonElement>) {
  const root = new THREE.Group();
  const objects = route.map((place) => {
    const anchor = anchors[place];
    const group = new THREE.Group();
    group.visible = false;
    group.position.fromArray(anchor.item);
    group.rotation.y = anchor.angle;
    group.scale.setScalar(anchor.size);
    root.add(group);
    const variants = tokens.map((token) => {
      const mesh = makeProp(token);
      group.add(mesh);
      return { mesh, token };
    });
    if (place !== "crane") {
      const length = place === "tree" ? 1.64 : 0.58;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, length, 6),
        new THREE.MeshBasicMaterial({ color: 0xe6bf72 }));
      cord.position.y = length / 2;
      group.add(cord);
    }
    return { place, group, variants, center: new THREE.Vector3().fromArray(anchor.center) };
  });
  const projected = new THREE.Vector3();
  const last = new THREE.Matrix4();
  const view = new THREE.Matrix4();
  return {
    root,
    show(active: Place | undefined, selected: Token | undefined) {
      for (const { place, group, variants } of objects) {
        group.visible = place === active && !!selected;
        for (const { mesh, token } of variants) mesh.visible = token === selected;
      }
    },
    project(camera: THREE.PerspectiveCamera) {
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (last.equals(view)) return;
      last.copy(view);
      for (const { place, center } of objects) {
        const marker = markers.get(place);
        if (!marker) continue;
        projected.copy(center).applyMatrix4(view);
        const { x, y, z } = projected;
        marker.hidden = z < -1 || z > 1 || Math.abs(x) > 0.96 || y > 0.73 || y < -0.83
          || Math.abs(camera.position.z - places.crane.eye[2]) > 0.01;
        marker.style.left = "clamp(44px, " + (x + 1) * 50 + "%, 100% - 44px)";
        marker.style.top = (1 - y) * 50 + "%";
      }
    },
  };
}
