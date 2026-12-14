import * as THREE from "three";

import { canvasTexture, radialGlow, randomSource } from "./gallery-materials";
import type { PlaceBox } from "./room";

const brass = 0xa77942;
const bronze = 0x58432c;
const stone = 0x223246;
const recess = 0x121d30;
const lamp = 0xffbd73;
const archBase = 3.63;
const archRise = 3.52;

export function addMoonArchitecture(
  bay: THREE.Group, wallCap: THREE.Group, box: PlaceBox, materials: Map<number, THREE.MeshStandardMaterial>,
  width: number, depth: number,
) {
  const edge = width / 2;
  const middle = -depth / 2;

  const gold = new THREE.MeshStandardMaterial({ color: brass, metalness: 0.42, roughness: 0.32, emissive: 0x9a5b27, emissiveIntensity: 0.38 });
  materials.set(brass, gold);
  materials.set(lamp, new THREE.MeshStandardMaterial({ color: lamp, emissive: 0xff964d, emissiveIntensity: 2.5 }));

  const archCurve = new THREE.CatmullRomCurve3(Array.from({ length: 31 }, (_, point) => {
    const theta = point * Math.PI / 30;
    return new THREE.Vector3((edge - 0.12) * Math.cos(theta), archBase + archRise * Math.sin(theta), 0);
  }));
  const arch = new THREE.TubeGeometry(archCurve, 48, 0.15, 7);
  const trim = new THREE.TubeGeometry(archCurve, 48, 0.031, 6);
  const archMaterial = new THREE.MeshStandardMaterial({ color: stone, roughness: 0.53 });
  for (const z of [-0.05, middle]) {
    const beam = new THREE.Mesh(arch, archMaterial);
    beam.position.z = z;
    bay.add(beam);
    for (const rim of [-0.126, 0.126]) {
      const molding = new THREE.Mesh(trim, gold);
      molding.position.z = z + rim;
      bay.add(molding);
    }
  }

  for (let rib = 1; rib < 12; rib++) {
    const theta = Math.PI * rib / 12;
    const x = (edge - 0.12) * Math.cos(theta);
    const y = archBase + archRise * Math.sin(theta);
    box(bay, [0.049, 0.058, depth], [x, y, middle], bronze).rotation.z = theta;
    box(bay, [0.015, 0.016, depth], [x, y - 0.03, middle], brass);
  }

  const halo = new THREE.MeshBasicMaterial({
    map: radialGlow(), color: 0xfc924f, transparent: true, opacity: 0.54, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const haloGeometry = new THREE.PlaneGeometry(1.52, 1.80);
  for (const side of [-1, 1]) {
    const wall = side * edge;
    box(bay, [0.17, archBase + 0.17, depth], [wall, archBase / 2, middle], recess);
    box(bay, [0.26, 0.22, depth], [wall - side * 0.055, archBase - 0.095, middle], stone);
    box(bay, [0.30, 0.037, depth], [wall - side * 0.055, archBase + 0.035, middle], brass);
    box(bay, [0.19, 0.12, depth], [side * 3.51, 0.047, middle], stone);
    for (const x of [2.55, 2.64, 3.42]) {
      box(bay, [0.018, 0.007, depth], [side * x, 0.014, middle], brass);
    }
    for (const z of [-2, -6]) {
      box(bay, [0.16, 0.20, 3.21], [side * 3.91, 3.31, z], stone);
      for (const y of [3.23, 3.41]) box(bay, [0.17, 0.017, 3.22], [side * 3.9, y, z], brass);
      for (let i = -10; i <= 10; i++) {
        const lozenge = box(bay, [0.018, 0.082, 0.082], [side * 3.82, 3.32, z + i * 0.15], brass);
        lozenge.rotation.x = Math.PI / 4;
      }
    }
    for (const z of [-0.06, middle]) {
      box(bay, [0.40, archBase, 0.36], [wall - side * 0.21, archBase / 2, z], stone);
      for (const offset of [-0.147, 0.147]) {
        box(bay, [0.047, 3.31, 0.035], [wall - side * 0.423, 1.82, z + offset], bronze);
      }
      for (const y of [0.13, 0.31, 3.28, 3.51]) {
        box(bay, [0.52, 0.094, 0.49], [wall - side * 0.20, y, z], brass);
      }
      box(bay, [0.25, 0.58, 0.20], [wall - side * 0.49, 2.65, z], bronze);
      box(bay, [0.17, 0.40, 0.145], [wall - side * 0.587, 2.67, z], lamp);
      for (const y of [2.44, 2.89]) {
        box(bay, [0.20, 0.065, 0.19], [wall - side * 0.54, y, z], brass);
      }
      const glow = new THREE.Mesh(haloGeometry, halo);
      glow.position.set(wall - side * 0.69, 2.67, z);
      glow.rotation.y = -side * Math.PI / 2;
      bay.add(glow);
    }
  }

  // The vault ends in an open, balustraded observatory.
  const gate = new THREE.Mesh(arch, archMaterial);
  gate.position.z = 0.04;
  wallCap.add(gate);
  for (const side of [-1, 1]) {
    const x = side * (edge - 0.16);
    box(wallCap, [0.42, archBase, 0.36], [x, archBase / 2, 0], stone);
    for (const y of [0.18, 3.38, 3.58]) box(wallCap, [0.56, 0.083, 0.45], [x, y, 0], brass);
  }
  box(wallCap, [width, 0.20, 0.35], [0, 0.10, 0], stone);
  for (const y of [0.23, 0.92, 1.01]) box(wallCap, [width, 0.035, 0.092], [0, y, 0], brass);
  for (let i = -20; i <= 20; i++) {
    box(wallCap, [0.025, 0.76, 0.03], [i * 0.214, 0.57, 0], bronze);
  }
  for (const x of [-3.42, -1.71, 0, 1.71, 3.42]) {
    box(wallCap, [0.14, 1.16, 0.14], [x, 0.58, 0], stone);
    box(wallCap, [0.19, 0.046, 0.19], [x, 1.15, 0], brass);
    box(wallCap, [0.11, 0.18, 0.11], [x, 1.26, 0], lamp);
    const glow = new THREE.Mesh(haloGeometry, halo);
    glow.position.set(x, 1.26, 0.082);
    wallCap.add(glow);
  }

  // Counterweighted brass pendants trace the curvature of the vault.
  const bead = new THREE.SphereGeometry(1, 12, 8);
  const chain = new THREE.CylinderGeometry(0.005, 0.005, 1, 5);
  for (const side of [-1, 1]) {
    for (const [x, z, drop] of [[3.02, -3.96, 1.52], [3.73, -4.01, 1.25], [2.14, -4, 0.68],
      [3.02, -0.07, 0.85], [3.73, -0.06, 1.48]]) {
      const y = archBase + archRise * Math.sqrt(1 - (x / (edge - 0.12)) ** 2);
      const cord = new THREE.Mesh(chain, gold);
      cord.position.set(side * x, y - drop / 2, z);
      cord.scale.y = drop;
      bay.add(cord);
      const light = new THREE.Mesh(bead, materials.get(lamp));
      light.position.set(side * x, y - drop, z);
      light.scale.set(0.049, 0.103, 0.049);
      bay.add(light);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.009, 6, 32), gold);
      rim.position.copy(light.position);
      bay.add(rim);
      const glow = new THREE.Mesh(haloGeometry, halo);
      glow.position.copy(light.position);
      glow.scale.setScalar(0.64);
      glow.position.z += 0.053;
      bay.add(glow);
    }
  }
}

function createOrrery(surface: THREE.Texture) {
  const orrery = new THREE.Group();
  orrery.position.set(0, 3.83, -6.68);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1.02, 72, 48), new THREE.MeshStandardMaterial({
    map: surface, bumpMap: surface, bumpScale: 0.008, emissiveMap: surface, emissive: 0xfff1de, emissiveIntensity: 0.55, roughness: 1,
  }));
  moon.rotation.set(0.06, -Math.PI / 2, -0.22);
  orrery.add(moon);
  const rings = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({
    color: 0xcf9f58, metalness: 0.4, roughness: 0.30, emissive: 0xe0a240, emissiveIntensity: 0.45,
  });
  const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 2.48, 12), metal);
  axis.rotation.z = 0.40;
  rings.add(axis);
  for (const [radius, x, y, z] of [[1.23, 0.12, 0.0, -0.36], [1.29, 0.12, 0.0, -0.36], [1.67, 1.27, -0.38, -0.38], [1.52, 0.47, 0.94, 0.3]]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 8, 128), metal);
    hoop.rotation.set(x, y, z);
    rings.add(hoop);
  }
  const markers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.011, 0.054, 0.013), metal, 96);
  const transform = new THREE.Matrix4();
  for (let index = 0; index < markers.count; index++) {
    const theta = index * Math.PI / 48;
    transform.makeRotationZ(-theta);
    if (index % 4 === 0) transform.scale(new THREE.Vector3(1.65, 2.1, 1));
    transform.setPosition(Math.sin(theta) * 1.26, Math.cos(theta) * 1.26, 0);
    markers.setMatrixAt(index, transform);
  }
  markers.rotation.set(0.12, 0, -0.36);
  rings.add(markers);
  orrery.add(rings);

  const halo = new THREE.Mesh(new THREE.PlaneGeometry(6.7, 6.7), new THREE.MeshBasicMaterial({
    map: radialGlow(), color: 0xa2c8ff, opacity: 0.76, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
  }));
  halo.position.z = -1.04;
  orrery.add(halo);

  return { orrery, moon, rings };
}

function lunarInlay() {
  const rosette = canvasTexture(768, 768, (ctx) => {
    ctx.translate(384, 384);
    const full = Math.PI * 2;
    ctx.strokeStyle = "#a77d49";
    for (const [radius, width] of [[341, 3], [326, 1], [279, 3], [258, 1], [145, 2]]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, full);
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (let index = 0; index < 48; index++) {
      ctx.rotate(full / 48);
      ctx.fillStyle = index % 4 === 0 ? "#b38752" : "#87643d";
      ctx.fillRect(-1.4, -321, 2.8, index % 4 === 0 ? 30 : 16);
    }
    for (let index = 0; index < 8; index++) {
      ctx.rotate(full / 8);
      const tip = index % 2 === 0 ? -246 : -174;
      ctx.beginPath();
      ctx.moveTo(0, tip);
      ctx.lineTo(36, -37);
      ctx.lineTo(0, 0);
      ctx.lineTo(-36, -37);
      ctx.closePath();
      ctx.fillStyle = "#70533578";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
  const inlay = new THREE.Mesh(new THREE.PlaneGeometry(4.45, 4.45), new THREE.MeshBasicMaterial({
    map: rosette, transparent: true, depthWrite: false, toneMapped: false,
  }));
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.set(0, 0.011, -5.25);
  return inlay;
}

function moonStone() {
  const texture = canvasTexture(1024, 1024, (ctx) => {
    const size = 1024;
    const random = randomSource(661);
    ctx.fillStyle = "#1d3047";
    ctx.fillRect(0, 0, size, size);
    const tileWidth = size / 6;
    const tileDepth = size / 4;
    for (let row = 0; row < 4; row++) {
      for (let column = -1; column < 6; column++) {
        const x = (column + (row % 2) * 0.5) * tileWidth;
        const y = row * tileDepth;
        const luminance = 18 + random() * 5;
        ctx.fillStyle = `hsl(217 32% ${luminance}%)`;
        ctx.fillRect(x + 1, y + 1, tileWidth - 2, tileDepth - 2);
        ctx.strokeStyle = "#9eb3cf1e";
        ctx.strokeRect(x + 2.5, y + 2.5, tileWidth - 5, tileDepth - 5);
      }
    }
    for (let index = 0; index < 2200; index++) {
      ctx.fillStyle = index % 2 === 0 ? "#c0d4e30a" : "#131c2914";
      ctx.fillRect(random() * size, random() * size, 2 + random() * 10, 1 + random() * 2);
    }

    // The sconces illuminate both ends of each repeat, including across bay boundaries.
    for (const x of [82, size - 82]) {
      for (const y of [0, size / 2, size]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1.65, 0.65);
        const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 160);
        light.addColorStop(0, "#e6a0666c");
        light.addColorStop(0.30, "#cb885844");
        light.addColorStop(1, "#a8703500");
        ctx.fillStyle = light;
        ctx.fillRect(-160, -160, 320, 320);
        ctx.restore();
      }
    }
    const moonlight = ctx.createLinearGradient(0, 0, size, 0);
    moonlight.addColorStop(0.20, "#85abd400");
    moonlight.addColorStop(0.50, "#85abd42b");
    moonlight.addColorStop(0.80, "#85abd400");
    ctx.fillStyle = moonlight;
    ctx.fillRect(0, 0, size, size);
  });
  texture.anisotropy = 8;
  return texture;
}

export function createMoonFloor(width: number, depth: number) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({
    map: moonStone(), toneMapped: false,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -depth / 2;
  return floor;
}

export function addMoonEffects(scene: THREE.Scene, surface: THREE.Texture) {
  const { orrery, moon, rings } = createOrrery(surface);
  scene.add(orrery, lunarInlay());
  const rim = new THREE.DirectionalLight(0xa5cfff, 1.45);
  rim.position.set(0, 8, -9);
  scene.add(rim);

  return (seconds: number) => {
    moon.rotation.y = -Math.PI / 2 + Math.sin(seconds * 0.033) * 0.17;
    rings.rotation.y = Math.sin(seconds * 0.13) * 0.31;
    rings.rotation.z = Math.sin(seconds * 0.21) * 0.14;
  };
}
