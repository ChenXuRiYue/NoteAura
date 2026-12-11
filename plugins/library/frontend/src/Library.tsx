import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, ChevronLeft, ChevronRight,
  Eye, Files, Footprints, History, List, LocateFixed, Maximize, Minimize, PanelLeft, PanelRight,
  RefreshCw, RotateCcw, Search, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { BookPreview } from "./BookPreview";
import { demoFiles, demoLibrary } from "./demo";
import { readCatalog, setSceneImmersive } from "./host";
import type { PalaceMap } from "./maps";
import { BOOKS_PER_BAY, formatVersionTime, modelFiles, modelVersions, parentFolder, type Book, type CatalogMode } from "./model";
import { createLibraryScene, type CameraMode, type LibraryScene, type MoveDirection, type QuickView } from "./scene";

const isPreview = window.parent === window;
const pageSize = 100;
const number = new Intl.NumberFormat("zh-CN");
const directions = [
  { direction: "forward", label: "前进", key: "W", icon: ArrowUp },
  { direction: "left", label: "左移", key: "A", icon: ArrowLeft },
  { direction: "back", label: "后退", key: "S", icon: ArrowDown },
  { direction: "right", label: "右移", key: "D", icon: ArrowRight },
] as const;
const quickViews = [
  { view: "left", label: "左架", hint: "左架（Q），再次点击切换同侧书架", key: "Q", icon: PanelLeft },
  { view: "aisle", label: "通道", hint: "通道（F）", key: "F", icon: Eye },
  { view: "right", label: "右架", hint: "右架（E），再次点击切换同侧书架", key: "E", icon: PanelRight },
] as const;

export default function Library({ map, onChooseMap }: { map: PalaceMap; onChooseMap: () => void }) {
  const [catalogMode, setCatalogMode] = useState<CatalogMode>("files");
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof readCatalog>> | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<CameraMode>("overview");
  const [bay, setBay] = useState(0);
  const [quickView, setQuickView] = useState<QuickView | null>("aisle");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [hovered, setHovered] = useState<Book | null>(null);
  const [threeDimensional, setThreeDimensional] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [listLimit, setListLimit] = useState(pageSize);
  const scene = useRef<LibraryScene | undefined>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const immersiveEntry = useRef<HTMLButtonElement>(null);
  const directoryToggle = useRef<HTMLButtonElement>(null);
  const previewTrigger = useRef<HTMLElement | null>(null);

  const filesMode = catalogMode === "files";
  const repository = catalog?.root.split(/[\\/]/).filter(Boolean).at(-1);
  const books = useMemo(() => {
    if (!catalog) return [];
    return catalog.mode === "files" ? modelFiles(catalog.entries) : modelVersions(catalog.entries);
  }, [catalog]);
  const selected = useMemo(() => books.find((book) => book.id === selectedId) ?? null, [books, selectedId]);
  const bayCount = Math.max(1, Math.ceil(books.length / BOOKS_PER_BAY));
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    const matches = term ? books.filter((book) => {
      const text = book.kind === "file" ? book.path : `${book.message}\n${formatVersionTime(book.time)}`;
      return text.toLocaleLowerCase().includes(term);
    }) : books;
    return filesMode ? matches : matches.slice().reverse();
  }, [books, filesMode, query]);
  const firstBook = books[0];
  const lastBook = books.at(-1);
  const firstYear = firstBook?.kind === "version" ? formatVersionTime(firstBook.time).slice(0, 4) : "";
  const lastYear = lastBook?.kind === "version" ? formatVersionTime(lastBook.time).slice(0, 4) : "";

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!immersive) return;
    setSceneImmersive(true);
    return () => setSceneImmersive(false);
  }, [immersive]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const request = isPreview ? Promise.resolve(filesMode ? demoFiles : demoLibrary) : readCatalog(catalogMode, controller.signal);
    void request.then((data) => {
      if (controller.signal.aborted) return;
      setCatalog(data);
      setLoading(false);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setError(filesMode ? "无法读取笔记库文件" : "无法读取版本历史");
      setLoading(false);
    });
    return () => controller.abort();
  }, [catalogMode, filesMode, refresh]);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const contextLost = (event: Event) => {
      event.preventDefault();
      scene.current?.dispose();
      scene.current = undefined;
      setThreeDimensional(false);
    };
    try {
      scene.current = createLibraryScene(surface, map, setHovered, (book) => {
        openPreview(book, surface);
      }, setBay, setQuickView);
    } catch {
      setThreeDimensional(false);
    }
    surface.addEventListener("webglcontextlost", contextLost);
    return () => {
      surface.removeEventListener("webglcontextlost", contextLost);
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, [map]);

  useEffect(() => { scene.current?.setBooks(books); }, [books]);
  useEffect(() => { scene.current?.setMode(mode); }, [mode]);
  useEffect(() => { scene.current?.markBook(selected); }, [selected]);
  useEffect(() => { list.current?.scrollTo(0, 0); }, [catalogMode, query]);

  function reloadCatalog(nextMode: CatalogMode) {
    setCatalogMode(nextMode);
    setCatalog(null);
    setSelectedId("");
    setError("");
    setLoading(true);
    if (nextMode !== catalogMode) {
      setQuery("");
      setListLimit(pageSize);
      scene.current?.stopMovement();
      scene.current?.reset();
    } else {
      setRefresh((value) => value + 1);
    }
  }

  function openPreview(book: Book, trigger: HTMLElement) {
    previewTrigger.current = trigger;
    scene.current?.stopMovement();
    setSelectedId(book.id);
    setDirectoryOpen(false);
  }

  function closePreview() {
    setSelectedId("");
    requestAnimationFrame(() => {
      const trigger = previewTrigger.current;
      const target = trigger?.getClientRects().length ? trigger
        : threeDimensional ? canvas.current : directoryToggle.current;
      target?.focus({ preventScroll: true });
    });
  }

  function move(direction: MoveDirection, pressed: boolean) {
    scene.current?.move(direction, pressed);
  }

  function toggleImmersive(next: boolean) {
    scene.current?.stopMovement();
    setImmersive(next);
    requestAnimationFrame(() => (next ? canvas.current : immersiveEntry.current)?.focus({ preventScroll: true }));
  }

  function runCameraAction(event: MouseEvent<HTMLButtonElement>, action: (activeScene: LibraryScene) => void) {
    if (scene.current) action(scene.current);
    if (event.detail > 0) canvas.current?.focus({ preventScroll: true });
  }

  return (
    <div className="library" data-immersive={immersive || undefined} data-directory-open={directoryOpen} onKeyDown={(event) => {
      if (event.key !== "Escape" || event.defaultPrevented || (!selected && !immersive)) return;
      event.preventDefault();
      event.stopPropagation();
      if (selected) closePreview();
      else toggleImmersive(false);
    }}>
      <header className="toolbar">
        <div className="identity">
          <button className="tool-button map-back" type="button" aria-label="选择地图" title="选择地图" onClick={onChooseMap}>
            <ArrowLeft size={17} aria-hidden="true" />
            <span>地图</span>
          </button>
          <div className="identity-copy">
            <h1 ref={heading} tabIndex={-1}>{map.name}</h1>
            <span>{repository ?? "笔记库"}</span>
          </div>
        </div>
        <div className="toolbar-actions">
          <div className="modes catalog-modes" role="group" aria-label="书架内容">
            <button type="button" aria-pressed={filesMode} onClick={() => { if (!filesMode) reloadCatalog("files"); }}>
              <Files size={15} aria-hidden="true" /><span>文件</span>
            </button>
            <button type="button" aria-pressed={!filesMode} onClick={() => { if (filesMode) reloadCatalog("versions"); }}>
              <History size={15} aria-hidden="true" /><span>版本</span>
            </button>
          </div>
          <div className="modes camera-modes" role="group" aria-label="视角">
            <button type="button" title="总览" aria-pressed={mode === "overview"} onClick={() => setMode("overview")} disabled={!threeDimensional || !!selected}>
              <Eye size={16} aria-hidden="true" /><span>总览</span>
            </button>
            <button type="button" title="漫游 · 点地面前往，拖动转头" aria-pressed={mode === "walk"} onClick={() => setMode("walk")} disabled={!threeDimensional || !!selected}>
              <Footprints size={15} aria-hidden="true" /><span>漫游</span>
            </button>
          </div>
          <span className="toolbar-divider" aria-hidden="true" />
          <button type="button" className="tool-button" title="回到入口（Home）" aria-label="回到入口" aria-keyshortcuts="Home"
            disabled={!threeDimensional || !!selected} onClick={(event) => runCameraAction(event, (active) => active.reset())}>
            <LocateFixed size={18} />
          </button>
          <button type="button" className="tool-button" title={filesMode ? "刷新文件" : "刷新版本历史"}
            aria-label={filesMode ? "刷新文件" : "刷新版本历史"} disabled={loading}
            onClick={() => reloadCatalog(catalogMode)}><RefreshCw size={17} /></button>
          <button type="button" className="tool-button" ref={immersiveEntry}
            title="沉浸式全屏" aria-label="沉浸式全屏" disabled={!threeDimensional || !!selected}
            onClick={() => toggleImmersive(true)}><Maximize size={17} aria-hidden="true" /></button>
          <button type="button" className="tool-button directory-toggle" aria-label="书目" title="书目" ref={directoryToggle}
            aria-controls="library-directory" aria-expanded={directoryOpen} onClick={() => setDirectoryOpen(!directoryOpen)}>
            <List size={19} />
          </button>
        </div>
      </header>

      <main className="library-main">
        <section className="scene" aria-label="三维图书馆">
          <canvas ref={canvas} tabIndex={threeDimensional ? 0 : -1} aria-label="图书馆三维视图"
            title="点地面前往，拖动或双指滑动转动视角" aria-hidden={!threeDimensional} inert={!!selected} />
          {immersive && !selected && (
            <button type="button" className="immersive-exit" title="退出沉浸（Esc）"
              aria-label="退出沉浸" aria-keyshortcuts="Escape" onClick={() => toggleImmersive(false)}>
              <Minimize size={17} aria-hidden="true" />
            </button>
          )}
          {!threeDimensional && <p className="scene-status" role="status">当前环境无法显示三维视图，仍可浏览书目。</p>}
          {loading && <p className="scene-status" role="status">{filesMode ? "正在读取文件" : "正在读取版本历史"}</p>}
          {error && <p className="scene-status" role="alert">{error}</p>}
          {!loading && !error && catalog && books.length === 0 && (
            <p className="scene-status" role="status">{!catalog.root
              ? "请先打开一个笔记库"
              : catalog.mode === "files" ? "这个笔记库还没有可上架的文件"
                : catalog.available ? "这个笔记库还没有版本记录" : "这个笔记库尚未启用版本记录"}</p>
          )}
          {threeDimensional && hovered && !selected && (
            <div className="book-tooltip" role="status"><BookOpen size={15} aria-hidden="true" />{hovered.title}</div>
          )}
          {threeDimensional && !selected && (
            <div className="inspection-controls">
              <div className="quick-views" role="group" aria-label="快速视角">
                {quickViews.map(({ view, label, hint, key, icon: Icon }) => (
                  <button key={view} type="button" title={hint} aria-keyshortcuts={key} aria-pressed={view === quickView}
                    onClick={(event) => runCameraAction(event, (active) => active.showView(view))}>
                    <Icon size={15} aria-hidden="true" /><span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="gallery-navigation" role="group" aria-label="书廊导航">
                {bayCount > 1 && (
                  <>
                    <button type="button" title="上一段书廊（Page Up）" aria-label="上一段书廊" aria-keyshortcuts="PageUp" disabled={bay <= 0}
                      onClick={(event) => runCameraAction(event, (active) => active.stepBay(-1))}><ChevronLeft size={18} aria-hidden="true" /></button>
                    <span className="bay-position" role="status" aria-label="当前书廊">{bay + 1} / {bayCount}</span>
                    <button type="button" title="下一段书廊（Page Down）" aria-label="下一段书廊" aria-keyshortcuts="PageDown" disabled={bay >= bayCount - 1}
                      onClick={(event) => runCameraAction(event, (active) => active.stepBay(1))}><ChevronRight size={18} aria-hidden="true" /></button>
                  </>
                )}
                <button type="button" title="转身 180°（R）" aria-label="转身 180°" aria-keyshortcuts="R"
                  onClick={(event) => runCameraAction(event, (active) => active.turnAround())}><RotateCcw size={16} aria-hidden="true" /></button>
              </div>
            </div>
          )}
          {threeDimensional && mode === "walk" && !selected && (
            <div className="movement" role="group" aria-label="漫游方向">
              {directions.map(({ direction, label, key, icon: Icon }) => (
                <button key={direction} type="button" className={direction} title={`${label}（${key}）`} aria-label={label}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    move(direction, true);
                  }}
                  onPointerUp={() => move(direction, false)}
                  onPointerCancel={() => move(direction, false)}
                  onLostPointerCapture={() => move(direction, false)}
                  onKeyDown={(event) => {
                    if (event.key === " " || event.key === "Enter") move(direction, true);
                  }}
                  onKeyUp={() => move(direction, false)}
                  onBlur={() => move(direction, false)}>
                  <Icon size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {selected && catalog && <BookPreview key={selected.id} book={selected} root={catalog.root} demo={isPreview} onClose={closePreview} />}
        </section>

        <aside className="directory" id="library-directory" aria-label="书目">
          <header className="directory-heading">
            <div>
              <h2>书目</h2>
              <p>{number.format(books.length)} 个{filesMode ? "文件" : "版本"}
                {firstYear && <span> · {firstYear}{firstYear !== lastYear && `–${lastYear}`}</span>}
                {catalog?.mode === "files" && catalog.truncated && <span> · 部分文件未列出</span>}
              </p>
            </div>
            <button className="tool-button directory-close" type="button" title="关闭书目" aria-label="关闭书目"
              onClick={() => setDirectoryOpen(false)}><X size={17} /></button>
          </header>

          <div className="directory-controls">
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} placeholder={filesMode ? "查找文件" : "查找版本"}
                aria-label={filesMode ? "查找文件" : "查找版本"}
                onChange={(event) => { setQuery(event.target.value); setListLimit(pageSize); }} />
            </label>
          </div>

          <div className="book-list" ref={list} aria-label={query.trim() ? "搜索结果" : filesMode ? "文件目录" : "版本目录"}>
            {query.trim() && <p className="result-count">{number.format(results.length)} 个结果</p>}
            {results.slice(0, listLimit).map((book) => (
              <button type="button" className="book-row" key={book.id} aria-current={book.id === selectedId ? "true" : undefined}
                onClick={(event) => {
                  scene.current?.focusBook(book);
                  openPreview(book, event.currentTarget);
                }}>
                <span className="book-marker" style={{ backgroundColor: `#${book.color.toString(16).padStart(6, "0")}` }} />
                <span className="book-meta">
                  <span className="book-title">{book.title}</span>
                  {book.kind === "file"
                    ? <span className="book-path" title={book.path}>{parentFolder(book.path)}</span>
                    : <time dateTime={book.time}>{formatVersionTime(book.time)}</time>}
                </span>
                <ChevronRight className="book-chevron" size={15} aria-hidden="true" />
              </button>
            ))}
            {results.length > listLimit && (
              <button type="button" className="show-more" onClick={() => setListLimit(listLimit + pageSize)}>显示更多</button>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
