import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { canvasTexture, paperEdgeTexture } from "./gallery-materials";
import type { Book } from "./model";
import { bookDimensions, bookPosition, shelfPose } from "./room";

// The cover boards overhang the page block. Both the tooling and the leather
// follow the same convex profile, including when a volume is pulled forward.
function roundedSpine() {
  const shape = new THREE.PlaneGeometry(1, 1, 10, 1);
  const position = shape.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    position.setZ(i, 0.455 + 0.055 * Math.sqrt(1 - 3.96 * x * x));
  }
  shape.computeVertexNormals();
  return shape;
}

function coverGeometry() {
  const spine = roundedSpine();
  const boards = [-1, 1].map((side) =>
    new THREE.BoxGeometry(0.058, 1, 0.957).translate(side * 0.471, 0, -0.0215));
  const hinge = new THREE.BoxGeometry(0.9, 0.995, 0.059).translate(0, 0, 0.428);
  const parts = [spine, ...boards, hinge];
  const geometry = mergeGeometries(parts);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < spine.attributes.position.count; i++) uv.setX(i, uv.getX(i) * 0.31);
  for (const part of parts) part.dispose();
  return geometry;
}

export function createBookModel(leather: THREE.Texture) {
  const bindingGeometry = coverGeometry();
  const paperGeometry = new THREE.BoxGeometry(0.89, 0.962, 0.864).translate(0, 0, -0.017);
  const pageTexture = paperEdgeTexture();
  const binding = new THREE.MeshStandardMaterial({
    map: leather, bumpMap: leather, bumpScale: 0.0016, roughness: 0.59,
  });
  const paper = new THREE.MeshStandardMaterial({ map: pageTexture, roughness: 0.93 });
  return {
    place(books: readonly Book[]) {
      const spines = new THREE.InstancedMesh(bindingGeometry, binding, books.length);
      const pages = new THREE.InstancedMesh(paperGeometry, paper, books.length);
      pages.instanceMatrix = spines.instanceMatrix;
      const transform = new THREE.Object3D();
      const color = new THREE.Color();
      for (const [index, book] of books.entries()) {
        bookDimensions(book, transform.scale);
        bookPosition(book, transform.position);
        transform.position.y += transform.scale.y / 2;
        transform.rotation.y = shelfPose(book.bookcase).angle;
        transform.updateMatrix();
        spines.setMatrixAt(index, transform.matrix);
        spines.setColorAt(index, color.setHex(book.color));
      }
      return { spines, pages };
    },
    dispose() {
      bindingGeometry.dispose();
      paperGeometry.dispose();
      pageTexture.dispose();
      leather.dispose();
      binding.dispose();
      paper.dispose();
    },
  };
}

const columns = 16;
const tileWidth = 72;
const tileHeight = 256;

function stampTitle(ctx: CanvasRenderingContext2D, book: Book) {
  const name = book.kind === "file" ? book.title.replace(/\.(md|mdx|markdown)$/i, "") : book.title;
  const title = Array.from(name.slice(0, 96));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name)) {
    const chars = title.length > 11 ? [...title.slice(0, 8), "⋮", ...Array.from(name.slice(-4)).slice(-2)] : title;
    const step = Math.min(24, 162 / chars.length);
    ctx.font = "600 " + Math.floor(step * 0.95) + "px 'Songti SC', 'Noto Serif CJK SC', serif";
    chars.forEach((char, index) => ctx.fillText(char, 0, (index - (chars.length - 1) / 2) * step));
  } else {
    ctx.rotate(Math.PI / 2);
    ctx.font = "600 19px Georgia, serif";
    const text = title.length > 24 ? title.slice(0, 23).join("") + "…" : name;
    ctx.fillText(text, 0, 0, 158);
  }
}

function decorate(ctx: CanvasRenderingContext2D, book: Book) {
  const style = (book.slot * 7 + book.shelf + book.bookcase) % 5;
  const pale = book.color === 0xd7c59f;
  const foil = ctx.createLinearGradient(-34, 0, 34, 0);
  foil.addColorStop(0, "#96643a");
  foil.addColorStop(0.32, "#ffe8a6");
  foil.addColorStop(0.56, "#edc87e");
  foil.addColorStop(1, "#96632e");

  const edge = ctx.createLinearGradient(-36, 0, 36, 0);
  edge.addColorStop(0, "#130a04ac");
  edge.addColorStop(0.08, "#210f0544");
  edge.addColorStop(0.21, "#fff3c526");
  edge.addColorStop(0.45, "#fff5e000");
  edge.addColorStop(0.86, "#1a0d0614");
  edge.addColorStop(1, "#12070599");
  ctx.fillStyle = edge;
  ctx.fillRect(-36, 0, 72, 256);

  if (style === 0 || style === 3) {
    ctx.fillStyle = style === 0 ? "#1b110d5e" : "#f1dfbdec";
    ctx.fillRect(-24, 34, 48, 177);
    ctx.strokeStyle = style === 0 ? foil : "#785937a6";
    ctx.lineWidth = 1.1;
    ctx.strokeRect(-21, 37, 42, 171);
  }
  ctx.fillStyle = foil;
  for (const y of [20, 223]) {
    const rib = ctx.createLinearGradient(0, y - 5, 0, y + 6);
    rib.addColorStop(0, "#12090400");
    rib.addColorStop(0.33, "#ffe1ac42");
    rib.addColorStop(0.65, "#16040387");
    rib.addColorStop(1, "#1d0b0400");
    ctx.fillStyle = rib;
    ctx.fillRect(-36, y - 5, 72, 11);
    ctx.fillStyle = foil;
    ctx.fillRect(-35, y, 70, style === 2 ? 3 : 1.6);
    if (style !== 1) ctx.fillRect(-35, y + 5, 70, 0.9);
  }
  ctx.save();
  ctx.translate(0, 123);
  ctx.fillStyle = pale || style === 3 ? "#291c14" : style === 1 ? "#ffeed0" : "#ffe3aa";
  ctx.shadowColor = "#1c09068c";
  ctx.shadowOffsetY = 1;
  stampTitle(ctx, book);
  ctx.restore();
  ctx.translate(0, 240);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-4, -4, 8, 8);
  if (style % 2 === 0) ctx.fillRect(-1.5, -1.5, 3, 3);
}

export function makeSpineTitles(books: readonly Book[], matrices: THREE.InstancedBufferAttribute) {
  const rows = Math.ceil(books.length / columns);
  const map = canvasTexture(columns * tileWidth, rows * tileHeight, (ctx) => {
    for (const [index, book] of books.entries()) {
      ctx.save();
      ctx.translate((index % columns + 0.5) * tileWidth, Math.floor(index / columns) * tileHeight);
      decorate(ctx, book);
      ctx.restore();
    }
  });
  const geometry = roundedSpine().translate(0, 0, 0.003);
  const offsets = new THREE.InstancedBufferAttribute(new Float32Array(books.length * 2), 2);
  for (let index = 0; index < books.length; index++) {
    offsets.setXY(index, index % columns / columns, 1 - (Math.floor(index / columns) + 1) / rows);
  }
  geometry.setAttribute("tileOffset", offsets);
  map.repeat.set(1 / columns, 1 / rows);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = "attribute vec2 tileOffset;\n" + shader.vertexShader.replace(
      "#include <uv_vertex>", "#include <uv_vertex>\n vMapUv += tileOffset;",
    );
  };
  const stamping = new THREE.InstancedMesh(geometry, material, books.length);
  stamping.instanceMatrix = matrices;
  return stamping;
}
