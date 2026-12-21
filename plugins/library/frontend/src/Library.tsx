import {
  BookOpen, ChevronLeft, ChevronRight, List, Maximize, Minimize, RefreshCw, Search, X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { BookPreview } from "./BookPreview";
import { demoFiles } from "./demo";
import { loadPins, savePins, readCatalog, setSceneImmersive } from "./host";
import { places, route, type Pins, type Place } from "./places";
import { BOOKS_PER_BAY, modelFiles, parentFolder, type Book } from "./model";
import { createLibraryScene, type LibraryScene } from "./scene";

const isPreview = window.parent === window;
const pageSize = 100;
const number = new Intl.NumberFormat("zh-CN");
const narrowDirectory = "(max-width: 680px)";

export default function Library() {
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof readCatalog>> | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [bay, setBay] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState("");
  const [hovered, setHovered] = useState("");
  const [pins, setPins] = useState<Pins | null>(null);
  const [saving, setSaving] = useState(false);
  const [pinError, setPinError] = useState("");
  const [hint, setHint] = useState("");
  const [threeDimensional, setThreeDimensional] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [listLimit, setListLimit] = useState(pageSize);
  const scene = useRef<LibraryScene | undefined>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);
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

  const root = catalog?.root;
  useEffect(() => {
    let live = true;
    setPins(null);
    setPinError("");
    if (root) void loadPins(root, isPreview).then((data) => {
      if (live) setPins(data);
    }).catch(() => {
      if (live) setPinError("地点暂不可用，请刷新重试");
    });
    return () => { live = false; };
  }, [root]);

  async function pin(path: string, place: Place | "") {
    if (!pins || !root || saving) return;
    const next = { ...pins };
    for (const key of route) if (next[key] === path) delete next[key];
    if (place) next[place] = path;
    setSaving(true);
    setPinError("");
    try {
      await savePins(root, next, isPreview);
      setPins(next);
    } catch {
      setPinError("地点未保存，请重试");
    } finally {
      setSaving(false);
    }
  }

  function visit(place: Place, trigger: HTMLElement) {
    scene.current?.visit(place);
    const path = pins?.[place];
    const book = path && books.find((entry) => entry.path === path);
    if (book) openPreview(book, trigger);
    else setHint(path ? "原文件未列出，可在笔记预览中重新放置" : "在笔记预览中选择「放置地点」，下次从这里打开");
  }

  const visitRef = useRef(visit);
  useLayoutEffect(() => { visitRef.current = visit; });
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(""), 3500);
    return () => clearTimeout(timer);
  }, [hint]);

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
      setImmersive(false);
      setDirectoryOpen(true);
      setThreeDimensional(false);
    };
    try {
      scene.current = createLibraryScene(surface, setHovered, (place) => visitRef.current(place, surface), (book) => {
        openPreview(book, surface);
      }, setBay);
    } catch {
      setImmersive(false);
      setDirectoryOpen(true);
      setThreeDimensional(false);
    }
    surface.addEventListener("webglcontextlost", contextLost);
    return () => {
      surface.removeEventListener("webglcontextlost", contextLost);
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, []);

  useEffect(() => { scene.current?.setBooks(books); }, [books]);
  useEffect(() => { scene.current?.setReading(!!selected); }, [selected]);
  useEffect(() => { list.current?.scrollTo(0, 0); }, [query]);

  function reloadCatalog() {
    setCatalog(null);
    setSelectedPath("");
    setError("");
    setLoading(true);
    setRefresh((value) => value + 1);
  }

  function openPreview(book: Book, trigger: HTMLElement) {
    setHint("");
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
      <List size={18} aria-hidden="true" /><span>书目</span>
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
          <div className="identity-copy">
            <h1>浮灯水榭</h1>
            <span>{repository ?? "笔记库"}</span>
          </div>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="tool-button" title="刷新文件" aria-label="刷新文件"
            disabled={loading || saving} onClick={reloadCatalog}><RefreshCw size={17} aria-hidden="true" /></button>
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
          {hint && !selected && <p className="scene-status" role="status">{hint}</p>}
          {threeDimensional && !selected && (
            <nav className="places" aria-label="记忆地点">
              {route.map((place) => (
                <button type="button" key={place} data-pinned={!!pins?.[place]}
                  title={pins?.[place] ?? "前往" + places[place].name}
                  onClick={(event) => visit(place, event.currentTarget)}>
                  {places[place].name}
                </button>
              ))}
              <button type="button" onClick={() => { setHint(""); scene.current?.shelves(); }}>书架</button>
            </nav>
          )}
          {threeDimensional && hovered && !selected && (
            <div className="book-tooltip" role="status"><BookOpen size={15} aria-hidden="true" />{hovered}</div>
          )}
          {threeDimensional && !selected && bayCount > 1 && (
            <div className="gallery-navigation" role="group" aria-label="书架翻页">
              <button type="button" title="上一组书架（Page Up）" aria-label="上一组书架" aria-keyshortcuts="PageUp" disabled={bay <= 0}
                onClick={(event) => stepBay(event, -1)}><ChevronLeft size={18} aria-hidden="true" /></button>
              <span className="bay-position" role="status" aria-label="当前书架组">{bay + 1} / {bayCount}</span>
              <button type="button" title="下一组书架（Page Down）" aria-label="下一组书架" aria-keyshortcuts="PageDown" disabled={bay >= bayCount - 1}
                onClick={(event) => stepBay(event, 1)}><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
          )}
          {selected && catalog && <BookPreview key={selected.path} book={selected} root={catalog.root} demo={isPreview}
            knownPaths={knownPaths} books={books} pins={pins} onPin={pin} saving={saving} pinError={pinError} onClose={closePreview} />}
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
