import * as THREE from "three";

import { canvasTexture, contactShadowTexture, paperEdgeTexture, randomSource } from "./gallery-materials";
import { formatVersionTime, parentFolder, type Book } from "./model";

function cover(book: Book) {
  return canvasTexture(384, 540, (ctx) => {
    ctx.fillStyle = "#" + book.color.toString(16).padStart(6, "0");
    ctx.fillRect(0, 0, 384, 540);
    const shading = ctx.createLinearGradient(0, 0, 384, 0);
    shading.addColorStop(0, "#0008");
    shading.addColorStop(0.03, "#fff2");
    shading.addColorStop(0.057, "#0006");
    shading.addColorStop(0.07, "#fff1");
    shading.addColorStop(1, "#0004");
    ctx.fillStyle = shading;
    ctx.fillRect(0, 0, 384, 540);
    const rand = randomSource(book.color);
    for (let i = 0; i < 25000; i++) {
      ctx.fillStyle = i % 2 ? "#20110822" : "#ffd5a31a";
      ctx.fillRect(rand() * 384, rand() * 540, 1 + rand(), 1);
    }
    const ink = book.color === 0xd7c59f ? "#3d2c19" : "#ffdea0";
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(40, 24, 321, 490);
    ctx.lineWidth = 1.25;
    ctx.strokeRect(47, 31, 307, 476);
    ctx.translate(200, 190);
    for (let i = 0; i < 32; i++) {
      ctx.rotate(Math.PI / 16);
      ctx.fillRect(-1, 49, 2, i % 4 === 0 ? 34 : 14);
    }
    ctx.beginPath();
    ctx.arc(0, 0, 39, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 31 : 9;
      ctx.lineTo(Math.cos(i * Math.PI / 8) * r, Math.sin(i * Math.PI / 8) * r);
    }
    ctx.fill();
    ctx.textAlign = "center";
    ctx.font = "600 45px 'Songti SC', serif";
    const title = Array.from(book.title.replace(/\.(md|markdown|mdx)$/i, ""));
    ctx.fillText(title.length > 12 ? title.slice(0, 11).join("") + "…" : title.join(""), 0, 139, 270);
    ctx.fillRect(-32, 180, 64, 2);
    ctx.font = "22px 'Songti SC', serif";
    ctx.fillText(book.kind === "file" ? parentFolder(book.path) : formatVersionTime(book.time), 0, 249, 265);
  });
}

// With fewer than two full cases, the first volumes sit behind the arrival
// camera. Face a selection toward the aisle as well, using the same Book objects.
export function makeDisplay(books: readonly Book[], z: number) {
  const group = new THREE.Group();
  group.position.z = z;
  const wood = new THREE.MeshStandardMaterial({ color: 0x492c21, roughness: 0.5 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe9b364, metalness: 0.34, roughness: 0.35 });
  const body = new THREE.BoxGeometry();
  function piece(size: [number, number, number], x: number, y: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(body, material);
    mesh.scale.set(...size);
    mesh.position.set(x, y, 0);
    group.add(mesh);
    return mesh;
  }
  const count = Math.min(3, books.length);
  const width = count * 0.81 + 0.38;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.9, 1.38),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), depthWrite: false, transparent: true }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.021;
  shadow.renderOrder = 2;
  group.add(shadow);
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.23);
    piece([0.105, 0.98, 0.51], x, 0.49, wood);
    for (const y of [0.09, 0.84]) piece([0.125, 0.029, 0.53], x, y, trim);
  }
  piece([width - 0.16, 0.14, 0.61], 0, 0.92, wood);
  piece([width - 0.035, 0.022, 0.71], 0, 0.99, trim);
  piece([width, 0.079, 0.74], 0, 1.04, wood);
  const paper = new THREE.MeshStandardMaterial({ map: paperEdgeTexture(), roughness: 0.92 });
  const volumes: THREE.Object3D[] = books.slice(0, count).map((book, index) => {
    const offset = index - (count - 1) / 2;
    const material = new THREE.MeshStandardMaterial({ color: book.color, roughness: 0.6 });
    const volume = piece([0.64, 0.894, 0.1], offset * 0.815, 1.54, paper);
    for (const z of [-0.55, 0.55]) {
      const board = new THREE.Mesh(body, material);
      board.scale.set(1.035, 1.03, 0.1);
      board.position.z = z;
      volume.add(board);
    }
    const spine = new THREE.Mesh(body, material);
    spine.scale.set(0.048, 1.03, 1.01);
    spine.position.x = -0.493;
    volume.add(spine);
    volume.rotation.set(-0.15, -offset * 0.18, 0, "YXZ");
    const jacket = new THREE.Mesh(new THREE.PlaneGeometry(1.035, 1.03),
      new THREE.MeshBasicMaterial({ map: cover(book), toneMapped: false }));
    jacket.position.z = 0.608;
    volume.add(jacket);
    const ledge = piece([0.54, 0.06, 0.04], offset * 0.815, 1.11, trim);
    ledge.position.z = 0.18;
    return volume;
  });
  return {
    group,
    pick(raycaster: THREE.Raycaster) {
      const hit = raycaster.intersectObjects(volumes, false)[0];
      return hit && { book: books[volumes.indexOf(hit.object)], distance: hit.distance };
    },
    pull(book: Book, amount: number) {
      const volume = volumes[books.indexOf(book)];
      if (volume) volume.position.z = amount;
    },
  };
}
