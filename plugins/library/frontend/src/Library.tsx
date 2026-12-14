import {
  ArrowLeft, BookOpen, ChevronLeft, ChevronRight, List, Maximize, Minimize, RefreshCw, Search, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { BookPreview } from "./BookPreview";
import { demoFiles } from "./demo";
import { readCatalog, setSceneImmersive } from "./host";
import type { PalaceMap } from "./maps";
import { BOOKS_PER_BAY, modelFiles, parentFolder, type Book } from "./model";
import { createLibraryScene, type LibraryScene } from "./scene";

const isPreview = window.parent === window;
const pageSize = 100;
const number = new Intl.NumberFormat("zh-CN");
const narrowDirectory = "(max-width: 680px)";

export default function Library({ map, onChooseMap }: { map: PalaceMap; onChooseMap: () => void }) {
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof readCatalog>> | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [bay, setBay] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState("");
  const [hovered, setHovered] = useState<Book | null>(null);
  const [threeDimensional, setThreeDimensional] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [directoryOpen, setDirectoryOpen] = useState(() => !window.matchMedia(narrowDirectory).matches);
  const [listLimit, setListLimit] = useState(pageSize);
  const scene = useRef<LibraryScene | undefined>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const immersiveEntry = useRef<HTMLButtonElement>(null);
  const directoryToggle = useRef<HTMLButtonElement>(null);
  const previewTrigger = useRef<HTMLElement | null>(null);

  const repository = catalog?.root.split(/[\\/]/).filter(Boolean).at(-1);
  const books = useMemo(() => modelFiles(catalog?.entries ?? []), [catalog]);
  const selected = useMemo(() => books.find((book) => book.path === selectedPath) ?? null, [books, selectedPath]);
  const knownPaths = useMemo(() => new Set(books.map(({ path }) => path)), [books]);
  const bayCount = Math.max(1, Math.ceil(books.length / BOOKS_PER_BAY));
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return term ? books.filter((book) => book.path.toLocaleLowerCase().includes(term)) : books;
  }, [books, query]);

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
    const request = isPreview ? Promise.resolve(demoFiles) : readCatalog(controller.signal);
    void request.then((data) => {
      if (controller.signal.aborted) return;
      setCatalog(data);
      setLoading(false);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setError("无法读取笔记库文件");
      setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);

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
      }, setBay);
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
  useEffect(() => { scene.current?.markBook(selected); }, [selected]);
  useEffect(() => { list.current?.scrollTo(0, 0); }, [query]);

  function reloadCatalog() {
    setCatalog(null);
    setSelectedPath("");
    setError("");
    setLoading(true);
    setRefresh((value) => value + 1);
  }

  function openPreview(book: Book, trigger: HTMLElement) {
    previewTrigger.current = trigger;
    scene.current?.stopMovement();
    setSelectedPath(book.path);
    if (window.matchMedia(narrowDirectory).matches) setDirectoryOpen(false);
  }

  function closePreview() {
    setSelectedPath("");
    requestAnimationFrame(() => {
      const trigger = previewTrigger.current;
      const target = trigger?.getClientRects().length ? trigger
        : threeDimensional ? canvas.current : directoryToggle.current;
      target?.focus({ preventScroll: true });
    });
  }

  function toggleImmersive(next: boolean) {
    scene.current?.stopMovement();
    setImmersive(next);
    requestAnimationFrame(() => (next ? canvas.current : immersiveEntry.current)?.focus({ preventScroll: true }));
  }

  function closeDirectory() {
    setDirectoryOpen(false);
    directoryToggle.current?.focus({ preventScroll: true });
  }

  function stepBay(event: MouseEvent<HTMLButtonElement>, direction: -1 | 1) {
    scene.current?.stepBay(direction);
    if (event.detail > 0) canvas.current?.focus({ preventScroll: true });
  }

  const directoryButton = (
    <button type="button" className="tool-button directory-toggle" aria-label="书目"
      title={directoryOpen ? "收起书目" : "展开书目"} ref={directoryToggle}
      aria-controls="library-directory" aria-expanded={directoryOpen} onClick={() => setDirectoryOpen((open) => !open)}>
      <List size={19} aria-hidden="true" />
    </button>
  );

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
          <button type="button" className="tool-button" title="刷新文件" aria-label="刷新文件"
            disabled={loading} onClick={reloadCatalog}><RefreshCw size={17} aria-hidden="true" /></button>
          <button type="button" className="tool-button" ref={immersiveEntry}
            title="沉浸式全屏" aria-label="沉浸式全屏" disabled={!threeDimensional || !!selected}
            onClick={() => toggleImmersive(true)}><Maximize size={17} aria-hidden="true" /></button>
          {!immersive && directoryButton}
        </div>
      </header>

      <main className="library-main">
        <section className="scene" aria-label="三维图书馆">
          <canvas ref={canvas} tabIndex={threeDimensional ? 0 : -1} aria-label="图书馆三维视图"
            title="点地面前往，拖动或双指滑动转动视角" aria-hidden={!threeDimensional} inert={!!selected} />
          {immersive && !selected && (
            <div className="immersive-controls">
              {directoryButton}
              <button type="button" className="tool-button" title="退出沉浸（Esc）"
                aria-label="退出沉浸" aria-keyshortcuts="Escape" onClick={() => toggleImmersive(false)}>
                <Minimize size={17} aria-hidden="true" />
              </button>
            </div>
          )}
          {!threeDimensional && <p className="scene-status" role="status">当前环境无法显示三维视图，仍可浏览书目。</p>}
          {loading && <p className="scene-status" role="status">正在读取文件</p>}
          {error && <p className="scene-status" role="alert">{error}</p>}
          {!loading && !error && catalog && books.length === 0 && (
            <p className="scene-status" role="status">{!catalog.root
              ? "请先打开一个笔记库"
              : "这个笔记库还没有可上架的文件"}</p>
          )}
          {threeDimensional && hovered && !selected && (
            <div className="book-tooltip" role="status"><BookOpen size={15} aria-hidden="true" />{hovered.title}</div>
          )}
          {threeDimensional && !selected && bayCount > 1 && (
            <div className="gallery-navigation" role="group" aria-label="书廊导航">
              <button type="button" title="上一段书廊（Page Up）" aria-label="上一段书廊" aria-keyshortcuts="PageUp" disabled={bay <= 0}
                onClick={(event) => stepBay(event, -1)}><ChevronLeft size={18} aria-hidden="true" /></button>
              <span className="bay-position" role="status" aria-label="当前书廊">{bay + 1} / {bayCount}</span>
              <button type="button" title="下一段书廊（Page Down）" aria-label="下一段书廊" aria-keyshortcuts="PageDown" disabled={bay >= bayCount - 1}
                onClick={(event) => stepBay(event, 1)}><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
          )}
          {selected && catalog && <BookPreview key={selected.path} book={selected} root={catalog.root} demo={isPreview}
            knownPaths={knownPaths} onClose={closePreview} />}
        </section>

        <aside className="directory" id="library-directory" aria-label="书目" hidden={!directoryOpen}>
          <header className="directory-heading">
            <div>
              <h2>书目</h2>
              <p>{number.format(books.length)} 个文件
                {catalog?.truncated && <span> · 部分文件未列出</span>}
              </p>
            </div>
            <button className="tool-button" type="button" title="关闭书目" aria-label="关闭书目"
              onClick={closeDirectory}><X size={17} aria-hidden="true" /></button>
          </header>

          <div className="directory-controls">
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} placeholder="查找文件" aria-label="查找文件"
                onChange={(event) => { setQuery(event.target.value); setListLimit(pageSize); }} />
            </label>
          </div>

          <div className="book-list" ref={list} aria-label={query.trim() ? "搜索结果" : "文件目录"}>
            {query.trim() && <p className="result-count">{number.format(results.length)} 个结果</p>}
            {results.slice(0, listLimit).map((book) => (
              <button type="button" className="book-row" key={book.path} aria-current={book.path === selectedPath ? "true" : undefined}
                onClick={(event) => {
                  scene.current?.focusBook(book);
                  openPreview(book, event.currentTarget);
                }}>
                <span className="book-marker" style={{ backgroundColor: `#${book.color.toString(16).padStart(6, "0")}` }} />
                <span className="book-meta">
                  <span className="book-title">{book.title}</span>
                  <span className="book-path" title={book.path}>{parentFolder(book.path)}</span>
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
