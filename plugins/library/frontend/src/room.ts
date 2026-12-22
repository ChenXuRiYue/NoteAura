import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { canvasTexture, contactShadowTexture } from "./gallery-materials";
import type { Textures } from "./lighting";
import { BOOKS_PER_SHELF, CASES_PER_BAY, SHELVES_PER_CASE, type Book } from "./model";
const CASE_WIDTH = 2.82;
const CASE_DEPTH = 0.53;
const LEVEL_HEIGHT = 0.65;
const localBookcases = [
  { x: -3.94, z: 2.12, angle: Math.PI / 2 },
  { x: -3.94, z: 5.35, angle: Math.PI / 2 },
  { x: -1.78, z: 7.37, angle: Math.PI },
  { x: 1.45, z: 7.37, angle: Math.PI },
];

const brass = 0xb19158;
const wood = 0x926f58;
const edgeWood = 0xbd9571;
const darkWood = 0x503b30;
const finish = (color: number | THREE.Color) => new THREE.MeshStandardMaterial({ color, roughness: 0.76 });

export function shelfHeight(shelf: number) {
  return 0.34 + shelf * LEVEL_HEIGHT;
}

type PlaceBox = (parent: THREE.Object3D, size: [number, number, number], position: [number, number, number], color: number) => THREE.Mesh;

export function createGallery(textures: Textures) {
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

  const grain = textures.wood;
  materials.set(brass, new THREE.MeshStandardMaterial({
    color: 0xe7b76b, metalness: 0.54, roughness: 0.29, emissive: 0x4d2e0d, emissiveIntensity: 0.38,
  }));
  for (const [color, roughness] of [[wood, 0.53], [edgeWood, 0.39], [darkWood, 0.63]]) {
    materials.set(color, new THREE.MeshStandardMaterial({ color, map: grain, bumpMap: grain, bumpScale: 0.0012, roughness }));
  }
  const shelfLighting = 0xffcf91;
  materials.set(shelfLighting, new THREE.MeshStandardMaterial({
    color: shelfLighting, emissive: 0xffa24d, emissiveIntensity: 0.52,
  }));
  const interior = new THREE.MeshStandardMaterial({ map: grain, color: 0x583621, roughness: 0.91 });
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
      box(group, [0.03, 2.7, 0.024], [x, 1.51, 0.326], darkWood);
      for (const offset of [-0.031, 0.031]) box(group, [0.008, 2.68, 0.009], [x + offset, 1.51, 0.324], brass);
      for (const y of [0.24, 2.84]) {
        box(group, [0.143, 0.092, 0.087], [x, y, 0.301], wood);
        box(group, [0.153, 0.014, 0.094], [x, y, 0.301], brass);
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
      if (level > 0) {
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

  bakeArchitecture(bay);
  return bay;
}

export function bakeArchitecture(root: THREE.Group) {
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
    const copies = parts.map((part) => {
      const copy = part.geometry.clone().applyMatrix4(part.matrixWorld);
      // Extrusions are non-indexed, unlike the boxes and cylinders sharing their material.
      if (!copy.index) copy.setIndex(Array.from({ length: copy.attributes.position.count }, (_, i) => i));
      return copy;
    });
    const merged = mergeGeometries(copies);
    for (const copy of copies) copy.dispose();
    if (!merged) continue;
    for (const part of parts) part.removeFromParent();
    root.add(new THREE.Mesh(merged, material));
  }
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
    plaque.position.set(shelf.x + Math.sin(shelf.angle) * 0.379, 2.99, shelf.z + Math.cos(shelf.angle) * 0.379);
    plaque.rotation.y = shelf.angle;
    parent.add(plaque);
  }
}

export function shelfPose(bookcase: number) {
  return localBookcases[bookcase % CASES_PER_BAY];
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
