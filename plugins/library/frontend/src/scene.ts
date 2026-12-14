import * as THREE from "three";

import { createBookModel, makeSpineTitles } from "./books";
import { makeDisplay } from "./display";
import { addLanterns } from "./lantern-pavilion";
import { addMotes, addSky, createGlaze, lightSurfaces, loadTextures } from "./lighting";
import type { PalaceMap } from "./maps";
import { BOOKS_PER_BAY, CASES_PER_BAY, type Book } from "./model";
import { addMoonEffects } from "./moon-atrium";
import {
  addGalleryLights, addShelfLabels, BAY_DEPTH, bookDimensions, bookPosition, createGallery,
  disposeRoom, GALLERY_WIDTH, shelfPose,
} from "./room";

const BOOK_TRAVEL = 0.084;
const FLOOR_EDGE = GALLERY_WIDTH / 2 - 1.04;
const END_CLEARANCE = 0.52;
const DISPLAY_CLEARANCE = 1.65;
const VIEW_DISTANCE = 27;
const VISIBLE_BAYS = Math.ceil(VIEW_DISTANCE / BAY_DEPTH);
const DRAWING_PIXEL_BUDGET = 5_760_000;

export function createLibraryScene(
  canvas: HTMLCanvasElement,
  map: PalaceMap,
  onHover: (book: Book | null) => void,
  onSelect: (book: Book) => void,
  onBayChange: (bay: number) => void,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  let disposed = false;
  const textures = loadTextures(map, () => { if (!disposed) invalidate(); });
  addSky(scene, textures.panorama);
  const animateMoon = textures.moon ? addMoonEffects(scene, textures.moon) : null;
  const lanterns = map.id === "lantern" ? addLanterns(scene) : null;
  const animated = !!(animateMoon || lanterns);
  const motes = animated ? addMotes(scene) : null;
  const glaze = animated ? createGlaze(!!lanterns, renderer.extensions.has("EXT_color_buffer_float")) : null;
  if (glaze) scene.add(glaze);
  const bookModel = createBookModel(textures.leather);
  scene.background = new THREE.Color(map.background);
  scene.fog = new THREE.Fog(map.background, 6, VIEW_DISTANCE);
  const { bay: bayTemplate, wallCap } = createGallery(map, textures);
  const resources = new THREE.Group();
  resources.add(bayTemplate, wallCap);
  const entrance = wallCap.clone();
  entrance.rotation.y = Math.PI;
  const endWall = wallCap.clone();
  scene.add(entrance, endWall);
  addGalleryLights(scene, map);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.04, VIEW_DISTANCE + 2);
  camera.rotation.order = "YXZ";

  const bays = new Map<number, {
    architecture: THREE.Group;
    contents: THREE.Group;
    books: readonly Book[];
    meshes?: ReturnType<typeof bookModel.place>;
    titles?: THREE.Mesh;
  }>();

  const outlineBase = new THREE.BoxGeometry(1, 1, 1);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(outlineBase),
    new THREE.LineBasicMaterial({ color: 0xffe6a3, transparent: true, opacity: 0.8 }));
  outlineBase.dispose();
  outline.visible = false;
  scene.add(outline);
  const destination = new THREE.Mesh(
    new THREE.RingGeometry(0.15, 0.195, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffe3a4, opacity: 0.86, transparent: true, depthWrite: false }),
  );
  destination.visible = false;
  scene.add(destination);

  let books: readonly Book[] = [];
  let bayCount = 1;
  let display: ReturnType<typeof makeDisplay> | null = null;
  let currentBay = -1;
  let frame = 0;
  let ambientFrame = 0;
  let dirty = true;
  let pointer: { id: number; x: number; y: number; moved: boolean } | null = null;
  let hovered: Book | null = null;
  const pulls = new Map<Book, { start: number; from: number; to: number; offset: number }>();
  let travel: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    started: number;
    duration: number;
  } | null = null;
  const raycaster = new THREE.Raycaster();
  const cursor = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const floorHit = new THREE.Vector3();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function unloadBay(index: number) {
    const bay = bays.get(index)!;
    if (bay.meshes) {
      const { spines, pages } = bay.meshes;
      scene.remove(spines, pages);
      spines.dispose();
      pages.dispose();
    }
    disposeRoom(bay.contents);
    scene.remove(bay.architecture, bay.contents);
    bays.delete(index);
  }

  function syncBays() {
    const index = bayAtCamera();
    if (index === currentBay) return;
    currentBay = index;
    onBayChange(index);
    const first = Math.max(0, index - VISIBLE_BAYS);
    const last = Math.min(bayCount - 1, index + VISIBLE_BAYS);

    for (const loaded of bays.keys()) {
      if (loaded < first || loaded > last) unloadBay(loaded);
    }
    for (let next = first; next <= last; next++) {
      if (bays.has(next)) continue;
      const architecture = bayTemplate.clone();
      architecture.position.z = -next * BAY_DEPTH;
      const contents = new THREE.Group();
      const labels = new THREE.Group();
      labels.position.z = architecture.position.z;
      addShelfLabels(labels, next);
      contents.add(labels);
      const slice = books.slice(next * BOOKS_PER_BAY, (next + 1) * BOOKS_PER_BAY);
      const meshes = slice.length ? bookModel.place(slice) : undefined;
      scene.add(architecture, contents);
      if (meshes) {
        lightSurfaces(meshes.spines, map);
        lightSurfaces(meshes.pages, map);
        scene.add(meshes.spines, meshes.pages);
      }
      bays.set(next, { architecture, contents, books: slice, meshes });
    }
    for (const [loaded, bay] of bays) {
      if (Math.abs(loaded - index) <= 1) {
        if (!bay.titles && bay.meshes) {
          bay.titles = makeSpineTitles(bay.books, bay.meshes.spines.instanceMatrix);
          bay.contents.add(bay.titles);
        }
      } else if (bay.titles) {
        disposeRoom(bay.titles);
        bay.titles.removeFromParent();
        bay.titles = undefined;
      }
    }
  }

  const invalidate = () => {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(draw);
  };

  function updateAmbience() {
    if (reducedMotion.matches) {
      ambientFrame = 0;
      animateMoon?.(0);
      if (motes) motes.value = 0;
    }
    if (document.visibilityState === "visible") invalidate();
  }

  function draw(now: number) {
    frame = 0;
    if (travel) {
      const progress = Math.min(1, Math.max(0, (now - travel.started) / travel.duration));
      const eased = progress * progress * (3 - 2 * progress);
      camera.position.lerpVectors(travel.from, travel.to, eased);
      if (progress === 1) travel = null;
      else frame = requestAnimationFrame(draw);
      dirty = true;
    }
    for (const [book, pull] of pulls) {
      const elapsed = THREE.MathUtils.clamp((now - pull.start) / 170, 0, 1);
      const t = reducedMotion.matches ? 1 : elapsed;
      pull.offset = pull.to + (pull.from - pull.to) * (1 - t) ** 3;
      moveBook(book, pull.offset);
      if (t === 1) pulls.delete(book);
      else if (!frame) frame = requestAnimationFrame(draw);
      dirty = true;
    }
    if (glaze && dirty) glaze.forceUpdate = true;
    if (animated && !outline.visible && !reducedMotion.matches && document.visibilityState === "visible") {
      if (now - ambientFrame >= 1000 / 24) {
        animateMoon?.(now / 1000);
        if (motes) motes.value = now / 1000;
        ambientFrame = now;
        dirty = true;
      }
      if (!frame) frame = requestAnimationFrame(draw);
    }
    if (dirty) {
      syncBays();
      if (lanterns) {
        const seconds = reducedMotion.matches ? 0 : ambientFrame / 1000;
        lanterns(seconds, camera.position.z);
        if (glaze) (glaze.material as THREE.ShaderMaterial).uniforms.time.value = seconds;
      }
      renderer.render(scene, camera);
    }
    dirty = false;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = (camera.aspect < 0.95 ? 69 : 62) + (animateMoon ? 4 : 0);
    camera.updateProjectionMatrix();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(DRAWING_PIXEL_BUDGET / (width * height)));
    renderer.setDrawingBufferSize(width, height, pixelRatio);
    invalidate();
  }

  function aimAtPointer(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    cursor.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(cursor, camera);
  }

  function bookAtPointer() {
    const featured = display?.pick(raycaster);
    let nearest = featured?.book ?? null;
    let distance = featured?.distance ?? VIEW_DISTANCE;
    for (const { books, meshes } of bays.values()) {
      if (!meshes) continue;
      const hit = raycaster.intersectObject(meshes.spines, false)[0];
      if (hit?.instanceId === undefined || hit.distance >= distance) continue;
      const book = books[hit.instanceId];
      const shelf = shelfPose(book.bookcase);
      if ((camera.position.x - shelf.x) * Math.sin(shelf.angle) <= 0.33) continue;
      nearest = book;
      distance = hit.distance;
    }
    return nearest;
  }

  function floorLimit() {
    return endWall.position.z + (display ? DISPLAY_CLEARANCE : END_CLEARANCE);
  }

  function floorAtPointer() {
    const hit = raycaster.ray.intersectPlane(floor, floorHit);
    if (!hit || Math.abs(hit.x) > FLOOR_EDGE
      || hit.z < -bayCount * BAY_DEPTH || hit.z > 0
      || hit.distanceToSquared(camera.position) > VIEW_DISTANCE ** 2) return null;
    hit.z = THREE.MathUtils.clamp(hit.z, floorLimit(), -END_CLEARANCE);
    return hit;
  }

  const bookMatrix = new THREE.Matrix4();
  function moveBook(book: Book, amount: number) {
    const bay = bays.get(Math.floor(book.bookcase / CASES_PER_BAY));
    if (!bay?.meshes) return;
    const index = bay.books.indexOf(book);
    if (index < 0) return;
    display?.pull(book, amount);
    const { spines } = bay.meshes;
    spines.getMatrixAt(index, bookMatrix);
    bookMatrix.elements[12] = bookPosition(book).x + Math.sin(shelfPose(book.bookcase).angle) * amount;
    spines.setMatrixAt(index, bookMatrix);
    spines.instanceMatrix.needsUpdate = true;
  }

  function pullBook(book: Book, to: number) {
    const from = pulls.get(book)?.offset ?? (to === 0 ? BOOK_TRAVEL : 0);
    pulls.set(book, { from, offset: from, start: performance.now(), to });
    invalidate();
  }

  function setHover(book: Book | null) {
    if (book === hovered) return;
    if (hovered) pullBook(hovered, 0);
    if (book) pullBook(book, BOOK_TRAVEL);
    hovered = book;
    onHover(book);
  }

  function showDestination(point: THREE.Vector3 | null) {
    if (!point && !destination.visible) return;
    destination.visible = !!point;
    if (point) destination.position.set(point.x, 0.024, point.z);
    invalidate();
  }

  function clearTarget() {
    showDestination(null);
    setHover(null);
    canvas.style.cursor = "";
  }

  function travelTo(to: THREE.Vector3) {
    stopMovement();
    clearTarget();
    if (reducedMotion.matches) {
      camera.position.copy(to);
    } else {
      travel = {
        from: camera.position.clone(),
        to,
        started: performance.now(),
        duration: THREE.MathUtils.clamp(camera.position.distanceTo(to) * 28, 90, 230),
      };
    }
    invalidate();
  }

  function bayAtCamera() {
    return Math.floor(-camera.position.z / BAY_DEPTH);
  }

  function stepBay(offset: -1 | 1) {
    const index = bayAtCamera() + offset;
    if (index < 0 || index >= bayCount) return;
    stopMovement();
    clearTarget();
    camera.position.set(0, 2.16, -index * BAY_DEPTH - 1);
    camera.rotation.set(0, 0, 0);
    invalidate();
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || pointer) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function onPointerMove(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) {
      if (pointer || travel || event.pointerType === "touch") return;
      aimAtPointer(event);
      const book = bookAtPointer();
      const point = book ? null : floorAtPointer();
      setHover(book);
      showDestination(point);
      canvas.style.cursor = book ? "pointer" : point ? "crosshair" : "";
      return;
    }
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: true };
    rotateView(dx, dy);
    canvas.style.cursor = "grabbing";
  }

  function rotateView(horizontal: number, vertical: number) {
    stopMovement();
    clearTarget();
    camera.rotation.y -= horizontal * 0.0055;
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - vertical * 0.0055, -1.05, 1.05);
    invalidate();
  }

  function onWheel(event: WheelEvent) {
    if (pointer || event.ctrlKey || event.metaKey) return;
    const deltaMode = event.deltaMode;
    const { deltaX, deltaY } = event;
    if (deltaX === 0 && deltaY === 0) return;
    const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    event.preventDefault();
    if (deltaMode === WheelEvent.DOM_DELTA_PAGE) {
      rotateView(deltaX * canvas.clientWidth, deltaY * canvas.clientHeight);
    } else {
      rotateView(deltaX * unit, deltaY * unit);
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return;
    const clicked = !pointer.moved;
    clearPointer();
    if (!clicked) return;
    aimAtPointer(event);
    const book = bookAtPointer();
    if (book) onSelect(book);
    else {
      const point = floorAtPointer();
      if (point) travelTo(new THREE.Vector3(point.x, camera.position.y, point.z));
    }
  }

  function clearPointer(event?: PointerEvent) {
    if (event && event.pointerId !== pointer?.id) return;
    pointer = null;
    clearTarget();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code !== "PageUp" && event.code !== "PageDown") return;
    event.preventDefault();
    stepBay(event.code === "PageUp" ? -1 : 1);
  }

  function stopMovement() {
    travel = null;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", clearPointer);
  canvas.addEventListener("lostpointercapture", clearPointer);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  const leave = () => { if (!pointer) clearTarget(); };
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("blur", clearTarget);
  window.addEventListener("blur", stopMovement);
  if (animated) {
    document.addEventListener("visibilitychange", updateAmbience);
    reducedMotion.addEventListener("change", updateAmbience);
  }
  endWall.position.z = -bayCount * BAY_DEPTH;
  camera.position.set(0, lanterns ? 1.37 : 1.76, -0.56);
  camera.lookAt(0, animateMoon ? 2.99 : 2.12, -8.0);
  resize();

  return {
    setBooks(value: readonly Book[]) {
      stopMovement();
      if (display) {
        scene.remove(display.group);
        disposeRoom(display.group);
        display = null;
      }
      books = value;
      if (books.length > 0 && books.length <= BOOKS_PER_BAY / 2) {
        display = makeDisplay(books, -BAY_DEPTH + 0.86);
        scene.add(display.group);
      }
      bayCount = Math.max(1, Math.ceil(books.length / BOOKS_PER_BAY));
      endWall.position.z = -bayCount * BAY_DEPTH;
      if (glaze) {
        glaze.scale.y = bayCount * BAY_DEPTH + (lanterns ? 60 : 0);
        glaze.position.z = endWall.position.z / 2;
      }
      camera.position.z = Math.max(camera.position.z, floorLimit());
      for (const index of bays.keys()) unloadBay(index);
      currentBay = -1;
      clearTarget();
      pulls.clear();
      invalidate();
    },
    markBook(book: Book | null) {
      outline.visible = book !== null;
      if (book) {
        const { x, y, z } = bookDimensions(book, outline.scale);
        outline.scale.set(x + 0.011, y + 0.012, z + 0.018);
        bookPosition(book, outline.position);
        outline.position.y += y / 2;
        outline.rotation.y = shelfPose(book.bookcase).angle;
      }
      invalidate();
    },
    focusBook(book: Book) {
      stopMovement();
      clearTarget();
      const angle = shelfPose(book.bookcase).angle;
      const target = bookPosition(book);
      target.y += bookDimensions(book).y / 2;
      camera.position.set(target.x + Math.sin(angle) * 1.27, target.y + 0.09, target.z);
      camera.lookAt(target);
      invalidate();
    },
    stepBay,
    stopMovement,
    dispose() {
      disposed = true;
      if (glaze) {
        scene.remove(glaze);
        glaze.geometry.dispose();
        glaze.dispose();
      }
      textures.panorama.dispose();
      if (animated) {
        document.removeEventListener("visibilitychange", updateAmbience);
        reducedMotion.removeEventListener("change", updateAmbience);
      }
      observer.disconnect();
      window.removeEventListener("blur", stopMovement);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", clearPointer);
      canvas.removeEventListener("lostpointercapture", clearPointer);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("blur", clearTarget);
      cancelAnimationFrame(frame);
      for (const index of bays.keys()) unloadBay(index);
      scene.remove(entrance, endWall);
      disposeRoom(scene);
      disposeRoom(resources);
      bookModel.dispose();
      renderer.dispose();
    },
  };
}

export type LibraryScene = ReturnType<typeof createLibraryScene>;
