import * as THREE from "three";

import { createBookModel, makeSpineTitles } from "./books";
import { buildGarden } from "./garden";
import { addLanterns } from "./lantern-pavilion";
import { addSky, createGlaze, loadTextures } from "./lighting";
import { BOOKS_PER_BAY, CASES_PER_BAY, type Book } from "./model";
import { canStand, floorHeight, gate, places, type Place, route } from "./places";
import { addShelfLabels, bookDimensions, bookPosition, createGallery, disposeRoom, shelfPose } from "./room";

const BOOK_TRAVEL = 0.084;
const VIEW_DISTANCE = 210;
const DRAWING_PIXEL_BUDGET = 5_760_000;

type View = { eye: readonly [number, number, number]; look: readonly [number, number, number] };

export function createLibraryScene(
  canvas: HTMLCanvasElement,
  onHover: (label: string) => void,
  onVisit: (place: Place) => void,
  onSelect: (book: Book) => void,
  onBayChange: (bay: number) => void,
  layer?: { root: THREE.Group; project: (camera: THREE.PerspectiveCamera) => void },
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  let disposed = false;
  const textures = loadTextures(() => { if (!disposed) invalidate(); });
  addSky(scene, textures.panorama);
  const lanterns = addLanterns(scene);
  const glaze = createGlaze(renderer.extensions.has("EXT_color_buffer_float"));
  scene.add(glaze);
  const bookModel = createBookModel(textures.leather);
  scene.background = new THREE.Color(0x886058);
  scene.fog = new THREE.FogExp2(0x587495, 0.022);
  const architecture = createGallery(textures);
  scene.add(architecture);
  const landmarks = buildGarden(scene, textures);
  const sun = new THREE.DirectionalLight(0xffd198, 1.14);
  // The fixed architecture and foliage need only one shadow pass.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  sun.position.set(-3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, bottom: -9, top: 9, near: 0.2, far: 26 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.018;
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
      obj.receiveShadow = true;
      obj.castShadow = !obj.material.userData.skipShadowCast;
    }
  });
  scene.add(sun, new THREE.HemisphereLight(0xabcaff, 0x938b87, 1.23));
  const camera = new THREE.PerspectiveCamera(62, 1, 0.04, VIEW_DISTANCE);
  camera.rotation.order = "YXZ";
  const labels = new THREE.Group();
  scene.add(labels);
  let meshes: ReturnType<typeof bookModel.place> | undefined;
  let visible: readonly Book[] = [];

  let reading = false;
  const destination = new THREE.Mesh(
    new THREE.RingGeometry(0.15, 0.195, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffe3a4, opacity: 0.86, transparent: true, depthWrite: false }),
  );
  destination.visible = false;
  scene.add(destination);
  if (layer) scene.add(layer.root);

  let books: readonly Book[] = [];
  let bayCount = 1;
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

  // Swap the collection on the same four physical shelves. The garden never moves.
  function showBay(index: number) {
    if (currentBay === index) return;
    clearTarget();
    pulls.clear();
    if (meshes) {
      scene.remove(meshes.spines, meshes.pages);
      meshes.spines.dispose();
      meshes.pages.dispose();
      meshes = undefined;
    }
    disposeRoom(labels);
    labels.clear();
    currentBay = index;
    onBayChange(index);
    addShelfLabels(labels, index);
    visible = books.slice(index * BOOKS_PER_BAY, (index + 1) * BOOKS_PER_BAY);
    if (visible.length) {
      meshes = bookModel.place(visible);
      scene.add(meshes.spines, meshes.pages);
      labels.add(makeSpineTitles(visible, meshes.spines.instanceMatrix));
    }
    invalidate();
  }

  const invalidate = () => {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(draw);
  };

  function updateAmbience() {
    if (reducedMotion.matches) {
      ambientFrame = 0;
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
    if (dirty) glaze.forceUpdate = true;
    if (!reading && !reducedMotion.matches && document.visibilityState === "visible") {
      if (now - ambientFrame >= 1000 / 24) {
        ambientFrame = now;
        dirty = true;
      }
      if (!frame) frame = requestAnimationFrame(draw);
    }
    if (dirty) {
      const seconds = reducedMotion.matches ? 0 : ambientFrame / 1000;
      lanterns(seconds);
      (glaze.material as THREE.ShaderMaterial).uniforms.time.value = seconds;
      renderer.render(scene, camera);
      layer?.project(camera);
    }
    dirty = false;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.96 / camera.aspect)), 54, 76);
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

  const hitPoint = new THREE.Vector3();
  const gatePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const desktop = new THREE.Box3(new THREE.Vector3(-2.75, 0.73, 3.06), new THREE.Vector3(0.18, 0.86, 4.65));
  function unobstructed(distance: number) {
    const ray = raycaster.ray;
    if (ray.intersectBox(desktop, hitPoint) && hitPoint.distanceTo(ray.origin) < distance) return false;
    if (ray.intersectPlane(gatePlane, hitPoint) && hitPoint.distanceTo(ray.origin) < distance
      && hitPoint.x > -4.35 && hitPoint.x < 0.56 && hitPoint.y < 3.3) {
      const dx = Math.abs(hitPoint.x - gate.x);
      return Math.hypot(dx, hitPoint.y - gate.y) < gate.radius
        || (dx < gate.halfPassage && hitPoint.y < gate.y);
    }
    return true;
  }

  function pick() {
    const bookHit = meshes && raycaster.intersectObject(meshes.spines, false)[0];
    let nearest: Place | Book | null = null;
    let distance = VIEW_DISTANCE;
    if (bookHit?.instanceId !== undefined) {
      const book = visible[bookHit.instanceId];
      const shelf = shelfPose(book.bookcase);
      const front = (camera.position.x - shelf.x) * Math.sin(shelf.angle)
        + (camera.position.z - shelf.z) * Math.cos(shelf.angle);
      if (front > 0.33) {
        nearest = book;
        distance = bookHit.distance;
      }
    }
    for (const place of route) {
      const hit = raycaster.intersectObjects(landmarks[place], false)[0];
      if (hit && hit.distance < distance) {
        distance = hit.distance;
        nearest = place;
      }
    }
    return nearest && unobstructed(distance) ? nearest : null;
  }

  function floorAtPointer() {
    floor.constant = 0;
    let hit = raycaster.ray.intersectPlane(floor, floorHit);
    // Resolve height on the inclined bridge before testing the shoreline.
    for (let i = 0; hit && i < 3; i++) {
      const height = floorHeight(hit.x, hit.z);
      if (Math.abs(height - hit.y) < 0.002) break;
      floor.constant = -height;
      hit = raycaster.ray.intersectPlane(floor, floorHit);
    }
    if (!hit || !canStand(hit.x, hit.z) || !unobstructed(hit.distanceTo(camera.position))) return null;
    return hit;
  }

  const bookMatrix = new THREE.Matrix4();
  function moveBook(book: Book, amount: number) {
    if (!meshes) return;
    const index = visible.indexOf(book);
    if (index < 0) return;
    const { spines } = meshes;
    spines.getMatrixAt(index, bookMatrix);
    bookMatrix.elements[12] = bookPosition(book).x + Math.sin(shelfPose(book.bookcase).angle) * amount;
    bookMatrix.elements[14] = bookPosition(book).z + Math.cos(shelfPose(book.bookcase).angle) * amount;
    spines.setMatrixAt(index, bookMatrix);
    spines.instanceMatrix.needsUpdate = true;
  }

  function pullBook(book: Book, to: number) {
    const from = pulls.get(book)?.offset ?? (to === 0 ? BOOK_TRAVEL : 0);
    pulls.set(book, { from, offset: from, start: performance.now(), to });
    invalidate();
  }

  function setHover(target: Book | Place | null) {
    const book = typeof target === "string" ? null : target;
    if (hovered !== book) {
      if (hovered) pullBook(hovered, 0);
      if (book) pullBook(book, BOOK_TRAVEL);
      hovered = book;
    }
    onHover(typeof target === "string" ? places[target].name : book?.title ?? "");
  }

  function showDestination(point: THREE.Vector3 | null) {
    if (!point && !destination.visible) return;
    destination.visible = !!point;
    if (point) destination.position.set(point.x, point.y + 0.024, point.z);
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
    // Cut across obstacles instead of interpolating the camera through a wall.
    const sample = new THREE.Vector3();
    const steps = Math.ceil(camera.position.distanceTo(to) / 0.1);
    for (let i = 1; i < steps; i++) {
      sample.lerpVectors(camera.position, to, i / steps);
      if (!canStand(sample.x, sample.z)) {
        camera.position.copy(to);
        invalidate();
        return;
      }
    }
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

  function visit(place: Place, view: View = places[place]) {
    stopMovement();
    clearTarget();
    const { eye, look } = view;
    camera.position.fromArray(eye);
    camera.lookAt(new THREE.Vector3(...look));
    invalidate();
  }

  function shelves() {
    stopMovement();
    clearTarget();
    camera.position.set(-1.87, 1.63, 2.08);
    camera.lookAt(-3.8, 1.51, 2.12);
    invalidate();
  }

  function stepBay(offset: -1 | 1) {
    const index = currentBay + offset;
    if (index < 0 || index >= bayCount) return;
    showBay(index);
    shelves();
  }

  function focusBook(book: Book) {
    stopMovement();
    clearTarget();
    showBay(Math.floor(book.bookcase / CASES_PER_BAY));
    const angle = shelfPose(book.bookcase).angle;
    const target = bookPosition(book);
    target.y += bookDimensions(book).y / 2;
    const distance = target.z > 3.15 && target.z < 4.47 ? 0.94 : 1.32;
    camera.position.set(target.x + Math.sin(angle) * distance, target.y + 0.09, target.z + Math.cos(angle) * distance);
    camera.lookAt(target);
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
      const book = pick();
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
    const book = pick();
    if (typeof book === "string") onVisit(book);
    else if (book) onSelect(book);
    else {
      const point = floorAtPointer();
      if (point) travelTo(new THREE.Vector3(point.x, point.y + 1.54, point.z));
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
  document.addEventListener("visibilitychange", updateAmbience);
  reducedMotion.addEventListener("change", updateAmbience);
  visit("crane");
  resize();

  return {
    setBooks(value: readonly Book[]) {
      stopMovement();
      books = value;
      bayCount = Math.max(1, Math.ceil(books.length / BOOKS_PER_BAY));
      const page = Math.max(0, Math.min(currentBay, bayCount - 1));
      currentBay = -1;
      showBay(page);
    },
    setReading(open: boolean) {
      reading = open;
      if (open) clearTarget();
      invalidate();
    },
    focusBook,
    visit,
    shelves,
    stepBay,
    stopMovement,
    dispose() {
      disposed = true;
      scene.remove(glaze);
      glaze.geometry.dispose();
      glaze.dispose();
      textures.panorama.dispose();
      document.removeEventListener("visibilitychange", updateAmbience);
      reducedMotion.removeEventListener("change", updateAmbience);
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
      disposeRoom(scene);
      bookModel.dispose();
      scene.traverse((obj) => { if (obj instanceof THREE.PointLight || obj instanceof THREE.DirectionalLight) obj.dispose(); });
      renderer.dispose();
    },
  };
}

export type LibraryScene = ReturnType<typeof createLibraryScene>;
