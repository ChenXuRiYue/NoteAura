import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import {
  canvasTexture, contactShadowTexture, lampGlows, runnerTexture,
} from "./gallery-materials";
import { addPavilion } from "./lantern-pavilion";
import { lightSurfaces, type Textures } from "./lighting";
import type { PalaceMap } from "./maps";
import { BOOKS_PER_SHELF, CASES_PER_BAY, SHELVES_PER_CASE, type Book } from "./model";
import { addMoonArchitecture, createMoonFloor } from "./moon-atrium";
import { addPlants } from "./plants";

export const GALLERY_WIDTH = 8.8;
export const BAY_DEPTH = 8.0;
const CASE_WIDTH = 2.82;
const CASE_DEPTH = 0.53;
const LEVEL_HEIGHT = 0.65;
const localBookcases = [
  { x: -4.01, z: -2.03, angle: Math.PI / 2 },
  { x: 4.01, z: -2.03, angle: -Math.PI / 2 },
  { x: -4.01, z: -5.82, angle: Math.PI / 2 },
  { x: 4.01, z: -5.82, angle: -Math.PI / 2 },
];

const wall = 0x345553;
const lightWall = 0x74877a;
const plaster = 0xd0c8aa;
const brass = 0xb19158;
const classicCabinet = { darkWood: 0x503b30, wood: 0x926f58, edgeWood: 0xbd9571 };
const finish = (color: number | THREE.Color) => new THREE.MeshStandardMaterial({ color, roughness: 0.76 });

export function shelfHeight(shelf: number) {
  return 0.34 + shelf * LEVEL_HEIGHT;
}

export type PlaceBox = (parent: THREE.Object3D, size: [number, number, number], position: [number, number, number], color: number) => THREE.Mesh;

export function createGallery(map: PalaceMap, textures: Textures) {
  const bay = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const box: PlaceBox = (parent, size, position, color) => {
    let material = materials.get(color);
    if (!material) {
      material = finish(color);
      materials.set(color, material);
    }
    const mesh = new THREE.Mesh(material.map ? geometry.clone() : geometry, material);
    if (material.map) {
      // The grain follows the long axis of each board, at a constant scale.
      const uv = mesh.geometry.attributes.uv;
      const vertical = size[1] > size[0] && size[1] > size[2];
      const offset = Math.abs(position[1] * 5.37 + position[0] * 1.7) % 1;
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 8);
        const u = uv.getX(i) * (face === 0 ? size[2] : size[0]);
        const v = uv.getY(i) * (face === 1 ? size[2] : size[1]);
        uv.setXY(i, (vertical ? v : u) / 2.8, (vertical ? u : v) / 1.45 + offset);
      }
    }
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };

  const modern = map.id === "daylight";
  const moonlit = map.id === "moon";
  const pavilion = map.id === "lantern";
  const { wood, edgeWood, darkWood } = modern
    ? { wood: 0xffedcd, edgeWood: 0xfff2d5, darkWood: 0x9e7856 }
    : classicCabinet;
  const grain = textures.wood;
  for (const color of [wall, lightWall, plaster, 0xd3cfc2, 0xe4dccb, 0x223246, 0x121d30]) {
    materials.set(color, new THREE.MeshStandardMaterial({ color, map: textures.wall, roughness: 0.87 }));
  }
  materials.set(brass, new THREE.MeshStandardMaterial({
    color: 0xe7b76b, metalness: 0.54, roughness: 0.29, emissive: 0x4d2e0d, emissiveIntensity: 0.38,
  }));
  for (const [color, roughness] of [[wood, 0.53], [edgeWood, 0.39], [darkWood, 0.63]]) {
    materials.set(color, new THREE.MeshStandardMaterial({ color, map: grain, bumpMap: grain, bumpScale: 0.0012, roughness }));
  }
  if (pavilion) {
    materials.set(0xffc072, new THREE.MeshStandardMaterial({ color: 0xffcf82, emissive: 0xff832e, emissiveIntensity: 2.6 }));
    addPavilion(bay, box, BAY_DEPTH, grain);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(60, BAY_DEPTH),
      new THREE.MeshBasicMaterial({ color: 0x392c42 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, -0.024, -BAY_DEPTH / 2);
    bay.add(pool);
  } else if (moonlit) {
    bay.add(createMoonFloor(GALLERY_WIDTH, BAY_DEPTH));
  } else {
    const planks = textures.floor!;
    planks.repeat.set(2, 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(GALLERY_WIDTH, BAY_DEPTH),
      new THREE.MeshStandardMaterial({ map: planks, color: modern ? 0xffe6ca : 0xb68363, bumpMap: planks, bumpScale: 0.008, roughness: 0.48 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -BAY_DEPTH / 2;
    bay.add(floor);
  }
  const shelfLighting = 0xffcf91;
  if (!modern) {
    materials.set(shelfLighting, new THREE.MeshStandardMaterial({
      color: shelfLighting, emissive: 0xffa24d, emissiveIntensity: moonlit ? 1.6 : 0.52, roughness: 0.7,
    }));
  }
  const interior = new THREE.MeshStandardMaterial({ map: grain, color: modern ? 0xb28762 : 0x583621, roughness: 0.91 });
  const backPanel = new THREE.PlaneGeometry(CASE_WIDTH - 0.05, LEVEL_HEIGHT - 0.06);
  const shadow = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const cabinetShadow = new THREE.PlaneGeometry(CASE_WIDTH + 0.94, 1.54);
  for (const shelf of localBookcases) {
    const group = new THREE.Group();
    group.position.set(shelf.x, 0, shelf.z);
    group.rotation.y = shelf.angle;
    bay.add(group);
    box(group, [CASE_WIDTH, 2.94, 0.11], [0, 1.48, -0.25], darkWood);
    for (const x of [-CASE_WIDTH / 2, CASE_WIDTH / 2]) {
      box(group, [0.13, 3.03, CASE_DEPTH], [x, 1.52, 0], wood);
      box(group, [0.082, 2.87, 0.055], [x, 1.53, 0.291], edgeWood);
      box(group, [0.03, 2.7, 0.024], [x, 1.51, 0.326], modern ? wood : darkWood);
      if (!modern) {
        for (const offset of [-0.031, 0.031]) box(group, [0.008, 2.68, 0.009], [x + offset, 1.51, 0.324], brass);
        for (const y of [0.24, 2.84]) {
          box(group, [0.143, 0.092, 0.087], [x, y, 0.301], wood);
          box(group, [0.153, 0.014, 0.094], [x, y, 0.301], brass);
        }
      }
    }
    for (let level = 0; level <= SHELVES_PER_CASE; level++) {
      const y = shelfHeight(level);
      box(group, [CASE_WIDTH + 0.05, 0.075, CASE_DEPTH], [0, y - 0.038, 0], wood);
      box(group, [CASE_WIDTH + 0.08, 0.041, 0.047], [0, y - 0.03, 0.279], edgeWood);
      box(group, [CASE_WIDTH + 0.08, 0.014, 0.045], [0, y - 0.064, 0.263], darkWood);
      if (level < SHELVES_PER_CASE) {
        const panel = new THREE.Mesh(backPanel, interior);
        panel.position.set(0, y + 0.29, -0.19);
        group.add(panel);
      }
      if (!modern && level > 0) {
        box(group, [CASE_WIDTH - 0.16, 0.008, 0.024], [0, y - 0.078, 0.241], shelfLighting);
        box(group, [CASE_WIDTH - 0.14, 0.006, 0.008], [0, y - 0.041, 0.303], brass);
      }
    }
    for (const [width, height, depth, y, color] of [
      [3.00, 0.15, 0.62, 3.01, wood], [3.06, 0.043, 0.68, 3.092, edgeWood],
      [3.14, 0.051, 0.73, 3.138, darkWood], [3.14, 0.022, 0.73, 3.17, edgeWood],
      [3.00, 0.148, 0.59, 0.097, wood], [3.07, 0.05, 0.66, 0.026, darkWood],
      [3.01, 0.038, 0.62, 0.181, edgeWood],
    ]) box(group, [width, height, depth], [0, y, 0.023], color);
    box(group, [0.25, 0.115, 0.014], [0, 2.99, 0.369], darkWood);
    box(group, [2.83, 0.079, 0.58], [0, 0.23, 0.018], darkWood);
    for (const side of [-1, 1]) {
      box(group, [1.14, 0.008, 0.012], [side * 0.754, 2.996, 0.345], brass);
      box(group, [1.14, 0.075, 0.04], [side * 0.754, 0.231, 0.294], wood);
    }
    const footShadow = new THREE.Mesh(cabinetShadow, shadow);
    footShadow.rotation.x = -Math.PI / 2;
    footShadow.position.set(0, 0.006, 0.28);
    group.add(footShadow);
  }

  const wallCap = new THREE.Group();
  if (modern) addDaylightArchitecture(bay, wallCap, box);
  else if (moonlit) addMoonArchitecture(bay, wallCap, box, materials, GALLERY_WIDTH, BAY_DEPTH);
  else if (!pavilion) addClassicArchitecture(bay, wallCap, box, materials);

  if (modern || map.id === "classic") addPlants(bay, wallCap, modern);
  bakeArchitecture(bay);
  bakeArchitecture(wallCap);
  lightSurfaces(bay, map);
  lightSurfaces(wallCap, map);
  return { bay, wallCap };
}

function bakeArchitecture(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const batches = new Map<THREE.Material, THREE.Mesh[]>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material) || object.material.transparent) return;
    const batch = batches.get(object.material) ?? [];
    batch.push(object);
    batches.set(object.material, batch);
  });
  for (const [material, parts] of batches) {
    if (parts.length < 2) continue;
    const copies = parts.map((part) => part.geometry.clone().applyMatrix4(part.matrixWorld));
    const merged = mergeGeometries(copies);
    for (const copy of copies) copy.dispose();
    if (!merged) continue;
    for (const part of parts) part.removeFromParent();
    root.add(new THREE.Mesh(merged, material));
  }
}

function archedWall(halfWidth: number, height: number, radius: number, sill: number, side: number, rise: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, 0);
  shape.lineTo(-halfWidth, height);
  shape.lineTo(halfWidth, height);
  shape.lineTo(halfWidth, 0);
  const opening = new THREE.Path();
  opening.moveTo(-radius, sill);
  opening.lineTo(radius, sill);
  opening.lineTo(radius, sill + side);
  opening.absellipse(0, sill + side, radius, rise, 0, Math.PI, false, 0);
  opening.closePath();
  shape.holes.push(opening);
  return new THREE.ShapeGeometry(shape, 32);
}

function addChandeliers(bay: THREE.Group, metal: THREE.Material) {
  const bulbs: number[] = [];
  const globe = new THREE.SphereGeometry(0.08, 16, 12);
  const glass = new THREE.MeshStandardMaterial({ color: 0xffedbc, emissive: 0xffb05c, emissiveIntensity: 3.2 });
  const stem = new THREE.CylinderGeometry(0.014, 0.014, 1, 8);
  const rim = new THREE.TorusGeometry(0.54, 0.024, 8, 48);
  for (const z of [-2, -6]) {
    const ring = new THREE.Mesh(rim, metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 3.75, z);
    bay.add(ring);
    const pole = new THREE.Mesh(stem, metal);
    pole.position.set(0, 4.52, z);
    pole.scale.y = 0.74;
    for (const [radius, tube] of [[0.08, 0.036], [0.28, 0.014], [0.87, 0.01]]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 6, 48), metal);
      collar.position.set(0, 4.91, z);
      collar.rotation.x = Math.PI / 2;
      bay.add(collar);
    }
    bay.add(pole);
    for (let i = 0; i < 10; i++) {
      const theta = i * Math.PI / 5;
      const x = 0.54 * Math.cos(theta);
      const dz = 0.54 * Math.sin(theta);
      const bulb = new THREE.Mesh(globe, glass);
      bulb.scale.y = 1.38;
      bulb.position.set(x, 3.89, z + dz);
      bay.add(bulb);
      bulbs.push(x, 3.88, z + dz);
      const cup = new THREE.Mesh(stem, metal);
      cup.scale.set(4.5, 0.072, 4.5);
      cup.position.set(x, 3.78, z + dz);
      bay.add(cup);
      if (i % 2) continue;
      const spoke = new THREE.Mesh(stem, metal);
      spoke.position.set(x / 2, 4.0, z + dz / 2);
      spoke.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, -0.5, dz).normalize());
      spoke.scale.y = Math.hypot(0.54, 0.5);
      bay.add(spoke);
    }
  }
  bay.add(lampGlows(bulbs, 1.24, 0.34));
}

function addClassicArchitecture(
  bay: THREE.Group, wallCap: THREE.Group, box: PlaceBox, materials: Map<number, THREE.MeshStandardMaterial>,
) {
  const middle = -BAY_DEPTH / 2;
  const wallX = GALLERY_WIDTH / 2;
  const { darkWood } = classicCabinet;
  const ceilingPanel = 0x748275;
  const ceilingInset = 0x536559;
  for (const [color, glow] of [[ceilingPanel, 0x625e46], [ceilingInset, 0x45473c]]) {
    materials.set(color, new THREE.MeshStandardMaterial({ color, map: materials.get(wall)!.map, emissive: glow, emissiveIntensity: 0.22, roughness: 0.9 }));
  }

  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.07, BAY_DEPTH - 0.38),
    new THREE.MeshStandardMaterial({ map: runnerTexture(), roughness: 0.98 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.011, middle);
  bay.add(rug);
  box(bay, [GALLERY_WIDTH, 0.13, BAY_DEPTH], [0, 5.12, middle], ceilingInset);
  for (const z of [-2, -6]) {
    for (const x of [-2.96, 0, 2.96]) {
      box(bay, [2.78, 0.10, 3.73], [x, 5.025, z], ceilingPanel);
      box(bay, [2.58, 0.035, 3.54], [x, 4.961, z], plaster);
      box(bay, [2.49, 0.042, 3.43], [x, 4.949, z], ceilingInset);
    }
  }

  for (const side of [-1, 1]) {
    const x = side * wallX;
    box(bay, [0.16, 3.38, BAY_DEPTH], [x, 1.67, middle], wall);
    for (const z of [-0.08, -3.96, -7.86]) box(bay, [0.15, 1.68, 0.31], [x, 4.15, z], wall);
    for (const [height, color] of [[0.16, darkWood], [3.38, lightWall], [4.9, lightWall]]) {
      box(bay, [0.12, 0.084, BAY_DEPTH], [x - side * 0.10, height, middle], color);
    }
    for (const z of [-0.16, middle]) {
      box(bay, [0.32, 4.88, 0.32], [x - side * 0.13, 2.44, z], lightWall);
      box(bay, [0.43, 0.16, 0.44], [x - side * 0.16, 0.18, z], darkWood);
      box(bay, [0.44, 0.15, 0.44], [x - side * 0.16, 3.78, z], plaster);
      for (const groove of [-0.09, 0, 0.09]) {
        box(bay, [0.025, 3.29, 0.025], [x - side * 0.3, 2.02, z + groove], plaster);
      }
    }
    for (const [offset, color] of [[0.32, plaster], [1.32, lightWall], [2.4, wall]]) {
      box(bay, [0.16, 0.16, BAY_DEPTH], [x - side * offset, 4.91, middle], color);
    }
  }

  const archGeometry = new THREE.TorusGeometry(wallX - 0.18, 0.142, 10, 52, Math.PI);
  const archTrimGeometry = new THREE.TorusGeometry(wallX - 0.2, 0.038, 8, 52, Math.PI);
  for (const z of [-0.16, middle]) {
    const archBeam = new THREE.Mesh(archGeometry, finish(lightWall));
    archBeam.scale.y = 0.28;
    archBeam.position.set(0, 3.8, z);
    bay.add(archBeam);
    for (const offset of [-0.12, 0.12]) {
      const trim = new THREE.Mesh(archTrimGeometry, finish(plaster));
      trim.scale.y = 0.28;
      trim.position.set(0, 3.8, z + offset);
      bay.add(trim);
    }
    box(bay, [GALLERY_WIDTH, 0.13, 0.24], [0, 4.91, z], lightWall);
  }

  const windowFrame = new THREE.TorusGeometry(1, 0.051, 8, 40, Math.PI);
  const archMaterial = materials.get(brass)!;
  addChandeliers(bay, archMaterial);
  for (const [index, shelf] of localBookcases.entries()) {
    const group = new THREE.Group();
    group.position.set(shelf.x, 0, shelf.z);
    group.rotation.y = shelf.angle;
    bay.add(group);
    const opening = new THREE.Mesh(archedWall(1.9, 1.65, 0.78, 0.16, 0.54, 0.7), materials.get(wall));
    opening.position.set(0, 3.33, -0.293);
    group.add(opening);
    const rim = new THREE.Mesh(windowFrame, archMaterial);
    rim.position.set(0, 4.03, -0.261);
    rim.scale.set(0.78, 0.7, 1);
    group.add(rim);
    for (const x of [-0.78, 0.78]) {
      box(group, [0.079, 0.57, 0.08], [x, 3.77, -0.258], brass);
    }
    box(group, [0.032, 1.21, 0.033], [0, 4.09, -0.25], darkWood);
    for (const y of [3.77, 4.027]) box(group, [1.55, 0.027, 0.033], [0, y, -0.25], darkWood);
    box(group, [1.73, 0.065, 0.28], [0, 3.48, -0.19], plaster);

    if (index >= 2) continue;
    const lampZ = middle;
    const lampX = Math.sign(shelf.x) * (wallX - 0.20);
    const lamp = new THREE.Group();
    lamp.position.set(lampX, 2.40, lampZ);
    bay.add(lamp);
    const arm = -Math.sign(lampX);
    box(lamp, [0.065, 0.275, 0.19], [0, 0, 0], brass);
    box(lamp, [0.26, 0.027, 0.028], [arm * 0.15, 0.09, 0], brass);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.19, 0.29, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xf2dda4, emissive: 0xe2a85c, emissiveIntensity: 0.75, roughness: 0.83, side: THREE.DoubleSide,
      }));
    shade.position.set(arm * 0.27, 0.23, 0);
    lamp.add(shade);
  }

  const endWall = new THREE.Mesh(archedWall(GALLERY_WIDTH / 2, 5.15, 1.28, 1.08, 1.474, 1.91), materials.get(wall));
  endWall.position.z = 0.08;
  wallCap.add(endWall);
  for (const height of [0.16, 0.85, 4.9]) {
    box(wallCap, [GALLERY_WIDTH, 0.085, 0.23], [0, height, 0], darkWood);
  }
  const endRim = new THREE.Mesh(windowFrame, finish(plaster));
  endRim.position.set(0, 2.554, 0.18);
  endRim.scale.set(1.28, 1.91, 1.5);
  wallCap.add(endRim);
  for (const side of [-1, 1]) {
    box(wallCap, [0.12, 1.48, 0.115], [side * 1.28, 1.817, 0.181], plaster);
    box(wallCap, [0.033, 2.85, 0.038], [side * 0.43, 2.50, 0.177], darkWood);
    box(wallCap, [1.50, 2.62, 0.077], [side * 2.64, 1.94, 0.12], lightWall);
    box(wallCap, [1.40, 2.52, 0.075], [side * 2.64, 1.94, 0.17], wall);
    box(wallCap, [1.29, 0.033, 0.041], [side * 2.64, 1.51, 0.216], lightWall);
  }
  box(wallCap, [0.044, 3.37, 0.044], [0, 2.763, 0.179], darkWood);
  for (const [y, width] of [[1.82, 2.56], [2.55, 2.56], [3.42, 2.27]]) {
    box(wallCap, [width, 0.032, 0.041], [0, y, 0.178], darkWood);
  }
  box(wallCap, [2.79, 0.084, 0.24], [0, 1.061, 0.16], plaster);
}

function addDaylightArchitecture(bay: THREE.Group, wallCap: THREE.Group, box: PlaceBox) {
  const wallX = GALLERY_WIDTH / 2;
  const modernWall = 0xd3cfc2;
  const beam = 0xe4dccb;
  const frame = 0x526466;
  box(bay, [0.07, 0.12, BAY_DEPTH], [0, 5.06, -4], frame);
  for (const side of [-1, 1]) {
    box(bay, [0.18, 3.50, BAY_DEPTH], [side * wallX, 1.75, -4], modernWall);
    box(bay, [0.18, 0.66, BAY_DEPTH], [side * wallX, 4.87, -4], modernWall);
    for (const z of [-0.32, -3.96, -7.6]) box(bay, [0.18, 1.1, 0.88], [side * wallX, 4.02, z], modernWall);
    for (let index = 0; index < 17; index++) {
      box(bay, [0.079, 0.12, BAY_DEPTH], [side * (1.62 + index * 0.16), 4.94, -4], 0xffedcd);
    }
    box(bay, [2.95, 0.16, BAY_DEPTH], [side * 2.93, 5.08, -4], beam);
    box(bay, [0.12, 0.2, BAY_DEPTH], [side * 1.46, 5.08, -4], frame);
    box(bay, [0.16, 0.15, BAY_DEPTH], [side * 4.27, 0.09, -4], frame);
  }
  for (const z of [-0.12, -4, -7.88]) box(bay, [GALLERY_WIDTH, 0.32, 0.24], [0, 5, z], beam);
  for (const { x, z } of localBookcases) {
    const frameX = x + Math.sign(x) * 0.27;
    for (const y of [3.50, 4.54]) box(bay, [0.09, 0.10, 2.79], [frameX, y, z], frame);
    for (const offset of [-1.37, 0, 1.37]) box(bay, [0.09, 1.10, 0.062], [frameX, 4.02, z + offset], frame);
  }
  for (const side of [-1, 1]) box(wallCap, [0.53, 5.2, 0.23], [side * 4.16, 2.60, 0.02], modernWall);
  box(wallCap, [GALLERY_WIDTH, 0.29, 0.35], [0, 0.145, 0], modernWall);
  box(wallCap, [GALLERY_WIDTH, 0.33, 0.3], [0, 5.025, 0], modernWall);
  box(wallCap, [8, 0.066, 0.55], [0, 0.3, 0.11], 0xffedcd);
  for (const x of [-3.9, -1.95, 0, 1.95, 3.9]) {
    box(wallCap, [0.07, 4.62, 0.11], [x, 2.57, 0.13], frame);
  }
  for (const y of [0.29, 3.64, 4.86]) {
    box(wallCap, [7.88, 0.075, 0.12], [0, y, 0.13], frame);
  }
}

export function addGalleryLights(scene: THREE.Scene, map: PalaceMap) {
  const daylight = new THREE.DirectionalLight(map.daylight.color, map.daylight.intensity);
  daylight.position.set(5, 6, 1.2);
  scene.add(daylight, new THREE.HemisphereLight(map.ambient.sky, map.ambient.ground, map.ambient.intensity));
  const fill = new THREE.DirectionalLight(map.fill.color, map.fill.intensity);
  fill.position.set(-6, 3.2, -2);
  scene.add(fill);
}

export function addShelfLabels(parent: THREE.Group, bay: number) {
  for (const [index, shelf] of localBookcases.entries()) {
    const label = canvasTexture(128, 48, (ctx) => {
      ctx.fillStyle = "#302a23";
      ctx.fillRect(0, 0, 128, 48);
      ctx.strokeStyle = "#bda27c";
      ctx.strokeRect(4, 4, 120, 40);
      ctx.fillStyle = "#e5d4ac";
      ctx.font = "25px Georgia";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(bay * CASES_PER_BAY + index + 1).padStart(2, "0"), 64, 25);
    });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.1), new THREE.MeshBasicMaterial({ map: label }));
    plaque.position.set(shelf.x + Math.sin(shelf.angle) * 0.379, 2.99, shelf.z);
    plaque.rotation.y = shelf.angle;
    parent.add(plaque);
  }
}

export function shelfPose(bookcase: number) {
  const shelf = localBookcases[bookcase % CASES_PER_BAY];
  return { ...shelf, z: shelf.z - Math.floor(bookcase / CASES_PER_BAY) * BAY_DEPTH };
}

export function bookPosition(book: Book, target = new THREE.Vector3()) {
  const shelf = shelfPose(book.bookcase);
  const spacing = (CASE_WIDTH - 0.23) / BOOKS_PER_SHELF;
  const left = slotEdge(book, book.slot);
  const right = slotEdge(book, book.slot + 1);
  const x = -CASE_WIDTH / 2 + 0.115 + spacing * (left + right) / 2;
  const forward = 0.077 + 0.048 * bookVariation(book, 37);
  const sin = Math.sin(shelf.angle);
  const cos = Math.cos(shelf.angle);
  return target.set(shelf.x + x * cos + forward * sin, shelfHeight(book.shelf), shelf.z - x * sin + forward * cos);
}

function bookVariation(book: Book, seed: number, slot = book.slot) {
  const value = Math.sin(slot * 12.9898 + book.shelf * 78.233 + book.bookcase * 4.77 + seed) * 43758.5453;
  return value - Math.floor(value);
}

function slotEdge(book: Book, edge: number) {
  if (edge === 0 || edge === BOOKS_PER_SHELF) return edge;
  return edge + 0.29 * (bookVariation(book, 13, edge) - 0.5);
}

export function bookDimensions(book: Book, target = new THREE.Vector3()) {
  const spacing = (CASE_WIDTH - 0.23) / BOOKS_PER_SHELF;
  const width = (slotEdge(book, book.slot + 1) - slotEdge(book, book.slot)) * spacing;
  return target.set(width - 0.006 - bookVariation(book, 81) * 0.009,
    0.398 + bookVariation(book, 19) * 0.15, 0.29 + bookVariation(book, 41) * 0.062);
}

export function disposeRoom(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    if ("map" in material && material.map instanceof THREE.Texture) textures.add(material.map);
    if ("bumpMap" in material && material.bumpMap instanceof THREE.Texture) textures.add(material.bumpMap);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}
