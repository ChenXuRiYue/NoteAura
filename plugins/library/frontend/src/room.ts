import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import {
  cabinetInteriorTexture, canvasTexture, contactShadowTexture, floorTexture, paperEdgeTexture,
  runnerTexture, walnutTexture, windowLightTexture,
} from "./gallery-materials";
import type { PalaceMap } from "./maps";
import { BOOKS_PER_SHELF, CASES_PER_BAY, SHELVES_PER_CASE, type Book } from "./model";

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

const wall = 0x4d635c;
const lightWall = 0x9fac95;
const plaster = 0xd0c8aa;
const brass = 0xb19158;
const classicCabinet = { darkWood: 0x34271e, wood: 0xa68059, edgeWood: 0xd7b486 };
const finish = (color: number | THREE.Color) => new THREE.MeshStandardMaterial({ color, roughness: 0.76 });

export function shelfHeight(shelf: number) {
  return 0.34 + shelf * LEVEL_HEIGHT;
}

type PlaceBox = (parent: THREE.Object3D, size: [number, number, number], position: [number, number, number], color: number) => THREE.Mesh;

export function createGallery(map: PalaceMap) {
  const bay = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const box: PlaceBox = (parent, size, position, color) => {
    let material = materials.get(color);
    if (!material) {
      material = finish(color);
      materials.set(color, material);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };

  const modern = map.id === "daylight";
  const { wood, edgeWood, darkWood } = modern
    ? { wood: 0xc9a470, edgeWood: 0xe7c996, darkWood: 0x987d5d }
    : classicCabinet;
  const grain = walnutTexture(modern);
  for (const [color, roughness] of [[wood, 0.53], [edgeWood, 0.39], [darkWood, 0.63]]) {
    materials.set(color, new THREE.MeshStandardMaterial({ color, map: grain, roughness }));
  }
  const planks = floorTexture(modern);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(GALLERY_WIDTH, BAY_DEPTH),
    new THREE.MeshStandardMaterial({ map: planks, bumpMap: planks, bumpScale: 0.017, roughness: 0.62 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -BAY_DEPTH / 2;
  bay.add(floor);
  const interior = new THREE.MeshStandardMaterial({ map: cabinetInteriorTexture(modern), roughness: 0.91 });
  const backPanel = new THREE.PlaneGeometry(CASE_WIDTH - 0.05, LEVEL_HEIGHT - 0.06);
  const shadow = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const cabinetShadow = new THREE.PlaneGeometry(CASE_WIDTH + 0.57, 0.84);
  for (const shelf of localBookcases) {
    const group = new THREE.Group();
    group.position.set(shelf.x, 0, shelf.z);
    group.rotation.y = shelf.angle;
    bay.add(group);
    box(group, [CASE_WIDTH, 2.94, 0.11], [0, 1.48, -0.25], darkWood);
    for (const x of [-CASE_WIDTH / 2, CASE_WIDTH / 2]) {
      box(group, [0.13, 3.03, CASE_DEPTH], [x, 1.52, 0], wood);
      box(group, [0.082, 2.87, 0.055], [x, 1.53, 0.291], edgeWood);
      box(group, [0.025, 2.7, 0.024], [x, 1.51, 0.326], darkWood);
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
    }
    for (const [width, height, depth, y, color] of [
      [3.00, 0.15, 0.62, 3.01, wood], [3.06, 0.043, 0.68, 3.092, edgeWood],
      [3.14, 0.051, 0.73, 3.138, darkWood], [3.14, 0.022, 0.73, 3.17, edgeWood],
      [3.00, 0.148, 0.59, 0.097, wood], [3.07, 0.05, 0.66, 0.026, darkWood],
      [3.01, 0.038, 0.62, 0.181, edgeWood],
    ]) box(group, [width, height, depth], [0, y, 0.023], color);
    box(group, [0.25, 0.115, 0.014], [0, 2.99, 0.369], darkWood);
    const footShadow = new THREE.Mesh(cabinetShadow, shadow);
    footShadow.rotation.x = -Math.PI / 2;
    footShadow.position.set(0, 0.003, 0.29);
    group.add(footShadow);
  }

  const wallCap = new THREE.Group();
  if (modern) addDaylightArchitecture(bay, wallCap, box);
  else addClassicArchitecture(bay, wallCap, box, materials);

  // Bake repeated trim and shelf parts into one draw call per shared material.
  bay.updateMatrixWorld(true);
  for (const material of materials.values()) {
    const parts: THREE.Mesh[] = [];
    bay.traverse((object) => {
      if (object instanceof THREE.Mesh && object.geometry === geometry && object.material === material) parts.push(object);
    });
    if (parts.length === 0) continue;
    const instances = new THREE.InstancedMesh(geometry, material, parts.length);
    for (const [index, part] of parts.entries()) {
      instances.setMatrixAt(index, part.matrixWorld);
      part.removeFromParent();
    }
    bay.add(instances);
  }

  return { bay, wallCap };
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
    materials.set(color, new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 0.46, roughness: 0.9 }));
  }
  materials.set(brass, new THREE.MeshStandardMaterial({ color: brass, metalness: 0.34, roughness: 0.36 }));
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
    box(bay, [0.16, 5.15, BAY_DEPTH], [x, 2.55, middle], wall);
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

  const windowShape = new THREE.Shape();
  windowShape.moveTo(-0.78, 0);
  windowShape.lineTo(0.78, 0);
  windowShape.lineTo(0.78, 0.54);
  windowShape.absellipse(0, 0.54, 0.78, 0.7, 0, Math.PI, false, 0);
  windowShape.lineTo(-0.78, 0);
  const glass = new THREE.ShapeGeometry(windowShape);
  const glassTexture = canvasTexture(128, 128, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 28, 128);
    sky.addColorStop(0, "#c2d6d3");
    sky.addColorStop(0.51, "#e0e1c4");
    sky.addColorStop(1, "#f9ddb0");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 128, 128);
    for (let x = 1; x < 128; x += 4) {
      ctx.fillStyle = x % 8 === 1 ? "#566a5d19" : "#ffffff35";
      ctx.fillRect(x, 0, 1, 128);
    }
  });
  const glassUV = glass.attributes.uv;
  for (let index = 0; index < glassUV.count; index++) {
    glassUV.setXY(index, (glassUV.getX(index) + 0.78) / 1.56, glassUV.getY(index) / 1.24);
  }
  const glassMaterial = new THREE.MeshBasicMaterial({ map: glassTexture, toneMapped: false });
  const windowFrame = new THREE.TorusGeometry(1, 0.051, 8, 40, Math.PI);
  const projection = new THREE.PlaneGeometry(2.84, 5.75);
  projection.rotateX(-Math.PI / 2).rotateY(-Math.PI / 2 + 0.20);
  const projectedLight = new THREE.MeshBasicMaterial({
    map: windowLightTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    opacity: 0.40, toneMapped: false,
  });
  const archMaterial = materials.get(brass)!;

  for (const [index, shelf] of localBookcases.entries()) {
    const group = new THREE.Group();
    group.position.set(shelf.x, 0, shelf.z);
    group.rotation.y = shelf.angle;
    bay.add(group);
    const pane = new THREE.Mesh(glass, glassMaterial);
    pane.position.set(0, 3.49, -0.285);
    group.add(pane);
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

    if (shelf.x > 0) {
      const sun = new THREE.Mesh(projection, projectedLight);
      sun.position.set(0.51, 0.018, shelf.z - 0.37);
      sun.renderOrder = 2;
      bay.add(sun);
    }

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

  box(wallCap, [GALLERY_WIDTH + 0.12, 5.15, 0.16], [0, 2.55, 0], wall);
  for (const [height, color] of [[0.16, darkWood], [3.38, lightWall], [4.9, lightWall]]) {
    box(wallCap, [GALLERY_WIDTH, 0.085, 0.23], [0, height, 0], color);
  }
  const endWindow = new THREE.Mesh(glass, glassMaterial);
  endWindow.position.set(0, 1.08, 0.159);
  endWindow.scale.set(1.63, 2.73, 1);
  wallCap.add(endWindow);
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
  const skylight = new THREE.MeshBasicMaterial({ color: 0xd5eafb });
  const roof = new THREE.PlaneGeometry(2.9, 3.77);
  roof.rotateX(Math.PI / 2);

  for (const z of [-2, -6]) {
    const pane = new THREE.Mesh(roof, skylight);
    pane.position.set(0, 5.17, z);
    bay.add(pane);
  }
  for (const side of [-1, 1]) {
    box(bay, [0.18, 5.2, BAY_DEPTH], [side * wallX, 2.6, -4], modernWall);
    box(bay, [2.95, 0.16, BAY_DEPTH], [side * 2.93, 5.08, -4], beam);
    box(bay, [0.12, 0.20, BAY_DEPTH], [side * 1.46, 5.08, -4], frame);
    box(bay, [0.16, 0.15, BAY_DEPTH], [side * 4.27, 0.09, -4], frame);
  }
  for (const z of [-0.12, -4, -7.88]) {
    box(bay, [GALLERY_WIDTH, 0.32, 0.24], [0, 5, z], beam);
  }

  const view = canvasTexture(768, 416, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 286);
    sky.addColorStop(0, "#8aabbf");
    sky.addColorStop(1, "#e8eeea");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 768, 416);
    const hills = [
      { color: "#a4b2b3", ridge: [267, 244, 222, 251, 206, 239, 218, 252, 237] },
      { color: "#829899", ridge: [267, 274, 230, 266, 290, 260, 274, 245, 253] },
      { color: "#526e69", ridge: [287, 269, 277, 305, 320, 293, 286, 274, 300] },
      { color: "#3a5956", ridge: [319, 304, 319, 340, 354, 353, 336, 315, 301] },
    ];
    for (const { color, ridge } of hills) {
      ctx.beginPath();
      ridge.forEach((y, index) => ctx.lineTo(index * 96, y));
      ctx.lineTo(768, 416);
      ctx.lineTo(0, 416);
      ctx.fillStyle = color;
      ctx.fill();
    }
  });

  for (const { x, z, angle } of localBookcases) {
    const transom = new THREE.Mesh(new THREE.PlaneGeometry(2.72, 1.03), skylight);
    transom.rotation.y = angle;
    transom.position.set(x + Math.sign(x) * 0.27, 4.02, z);
    bay.add(transom);
    for (const y of [3.50, 4.54]) {
      box(bay, [0.09, 0.10, 2.79], [transom.position.x, y, z], frame);
    }
    for (const offset of [-1.37, 0, 1.37]) {
      box(bay, [0.09, 1.10, 0.062], [transom.position.x, 4.02, z + offset], frame);
    }
  }

  box(wallCap, [GALLERY_WIDTH + 0.12, 5.15, 0.16], [0, 2.55, 0], modernWall);
  const endWindow = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 4.55), new THREE.MeshBasicMaterial({ map: view }));
  endWindow.position.set(0, 2.57, 0.101);
  wallCap.add(endWindow);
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
  const x = -CASE_WIDTH / 2 + 0.115 + spacing * (book.slot + 0.5);
  const sin = Math.sin(shelf.angle);
  const cos = Math.cos(shelf.angle);
  return target.set(shelf.x + x * cos + 0.11 * sin, shelfHeight(book.shelf), shelf.z - x * sin + 0.11 * cos);
}

export function bookDimensions(book: Book, target = new THREE.Vector3()) {
  const variant = book.slot * 13 + book.shelf * 7 + book.bookcase * 3;
  return target.set(0.094 + (variant % 5) * 0.013, 0.365 + (variant % 11) * 0.018, 0.23 + (variant % 4) * 0.013);
}

export function addBooks(parent: THREE.Group, books: readonly Book[]) {
  const bindingTexture = canvasTexture(64, 128, (ctx) => {
    ctx.fillStyle = "#eee4d5";
    ctx.fillRect(0, 0, 64, 128);
    for (let x = 1; x < 64; x += 2) {
      ctx.fillStyle = x % 4 === 1 ? "#36261f36" : "#ffffff54";
      ctx.fillRect(x, 0, 1, 128);
    }
    for (let y = 1; y < 128; y += 3) {
      ctx.fillStyle = y % 2 === 0 ? "#48392d29" : "#ffffff32";
      ctx.fillRect(0, y, 64, 1);
    }
  });
  const binding = new THREE.MeshStandardMaterial({ map: bindingTexture, roughness: 0.77 });
  const paper = new THREE.MeshStandardMaterial({ map: paperEdgeTexture(), roughness: 0.93 });
  const foil = new THREE.MeshStandardMaterial({ color: 0xddb675, metalness: 0.25, roughness: 0.43 });
  const rounded = new RoundedBoxGeometry(1, 1, 1, 2, 0.15);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const spine = new THREE.InstancedMesh(rounded, binding, books.length);
  const covers = new THREE.InstancedMesh(box, binding, books.length * 2);
  const bands = new THREE.InstancedMesh(box, foil, books.length * 2);
  const pages = new THREE.InstancedMesh(box, paper, books.length);
  const shade = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), depthWrite: false, transparent: true }),
    books.length,
  );
  shade.geometry.rotateX(-Math.PI / 2);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  const dimensions = new THREE.Vector3();
  const center = new THREE.Vector3();
  for (const [index, book] of books.entries()) {
    const angle = shelfPose(book.bookcase).angle;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const { x: width, y: height, z: depth } = bookDimensions(book, dimensions);
    bookPosition(book, center);
    transform.position.copy(center);
    transform.rotation.y = angle;
    transform.position.y += 0.003;
    transform.scale.set(width + 0.086, 1, depth + 0.042);
    transform.updateMatrix();
    shade.setMatrixAt(index, transform.matrix);

    transform.position.set(center.x + sin * (depth / 2 - 0.022), center.y + height / 2, center.z + cos * (depth / 2 - 0.022));
    transform.scale.set(width, height, 0.055);
    transform.updateMatrix();
    spine.setMatrixAt(index, transform.matrix);
    color.setHex(book.color);
    spine.setColorAt(index, color);

    transform.position.set(center.x, center.y + height / 2, center.z);
    transform.scale.set(width - 0.018, height - 0.027, depth - 0.019);
    transform.updateMatrix();
    pages.setMatrixAt(index, transform.matrix);

    for (const [side, direction] of [-1, 1].entries()) {
      const offset = direction * (width / 2 - 0.0045);
      transform.position.set(center.x + cos * offset, center.y + height / 2, center.z - sin * offset);
      transform.scale.set(0.009, height, depth);
      transform.updateMatrix();
      covers.setMatrixAt(index * 2 + side, transform.matrix);
      covers.setColorAt(index * 2 + side, color);

      transform.position.set(center.x + sin * (depth / 2 + 0.005), center.y + height * (side === 0 ? 0.115 : 0.885),
        center.z + cos * (depth / 2 + 0.005));
      transform.scale.set(width * 0.79, book.slot % 3 === 0 ? 0.008 : 0.004, 0.005);
      transform.updateMatrix();
      bands.setMatrixAt(index * 2 + side, transform.matrix);
    }
  }
  parent.add(shade, covers, pages, spine, bands);
  return spine;
}

export function makeSpineTitles(books: readonly Book[]) {
  const columns = 16;
  const rows = Math.ceil(books.length / columns);
  const cellWidth = 128;
  const cellHeight = 32;
  const map = canvasTexture(columns * cellWidth, rows * cellHeight, (ctx) => {
    ctx.font = "600 15px Georgia, 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [index, book] of books.entries()) {
      const x = index % columns * cellWidth;
      const y = Math.floor(index / columns) * cellHeight;
      const glyphs = Array.from(book.title.slice(0, 40));
      let label = glyphs.join("");
      if (label !== book.title || ctx.measureText(label).width > 109) {
        while (glyphs.length > 1 && ctx.measureText(glyphs.join("") + "…").width > 109) glyphs.pop();
        label = glyphs.join("") + "…";
      }
      ctx.fillStyle = book.color === 0xcbbe98 ? "#392e25" : "#f1d8a4";
      ctx.fillText(label, x + cellWidth / 2, y + cellHeight / 2);
    }
  });
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const center = new THREE.Vector3();
  const dimensions = new THREE.Vector3();
  for (const [index, book] of books.entries()) {
    const angle = shelfPose(book.bookcase).angle;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const { x: width, y: height, z: depth } = bookDimensions(book, dimensions);
    bookPosition(book, center);
    const front = depth / 2 + 0.007;
    for (const [x, y] of [[-1, 1], [-1, -1], [1, -1], [1, 1]]) {
      positions.push(center.x + front * sin + x * width * 0.31 * cos,
        center.y + height * (0.50 + y * 0.30), center.z + front * cos - x * width * 0.31 * sin);
    }
    const left = (index % columns + 0.01) / columns;
    const right = left + 0.98 / columns;
    const top = 1 - (Math.floor(index / columns) + 0.04) / rows;
    const bottom = top - 0.92 / rows;
    uvs.push(right, top, left, top, left, bottom, right, bottom);
    const base = index * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, alphaTest: 0.035, toneMapped: false,
  }));
}

export function disposeRoom(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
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
