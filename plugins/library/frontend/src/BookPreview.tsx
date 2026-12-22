import { ArrowLeft, BookOpen, FileText, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";

import { readDemoImage, readDemoWorkspaceFile } from "./demo";
import { openWebsite, readWorkspaceFile, readWorkspaceImage, type FilePreview, type ImagePreview } from "./host";
import { ImageDialog, PreviewImage, type OpenImage } from "./ImagePreview";
import { places, route, type Pins, type Place } from "./places";
import { shelfLabel, type Book } from "./model";
import { fileName, isImage, isMarkdown } from "./preview-path";

const MarkdownPreview = lazy(() => import("./MarkdownPreview"));

const unavailable = {
  missing: "找不到文件内容",
  unsupported: "此文件格式无法预览",
  too_large: "文件超出预览大小限制",
};

type PreviewLocation = { path: string; anchor: string };

export function BookPreview({
  book, root, demo, knownPaths, onClose, books, pins, onPin, saving, pinError,
}: {
  book: Book;
  books: Book[];
  pins: Pins | null;
  onPin: (path: string, place: Place | "") => void;
  saving: boolean;
  pinError: string;
  root: string;
  demo: boolean;
  knownPaths: ReadonlySet<string>;
  onClose: () => void;
}) {
  const [trail, setTrail] = useState<PreviewLocation[]>([]);
  const [expanded, setExpanded] = useState<{ src: string; alt: string; trigger: HTMLButtonElement }>();
  const [sourceView, setSourceView] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const linked = trail.at(-1);
  const path = linked?.path ?? book.path;
  const current = linked ? books.find((entry) => entry.path === path) : book;
  const place = route.find((key) => pins?.[key] === path);

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);

  const navigate = useCallback((path: string, anchor: string) => {
    setTrail((current) => [...current, { path, anchor }]);
    setSourceView(false);
    requestAnimationFrame(() => body.current?.focus({ preventScroll: true }));
  }, []);

  const expandImage = useCallback<OpenImage>((src, alt, trigger) => setExpanded({ src, alt, trigger }), []);

  function goBack() {
    setTrail((current) => current.slice(0, -1));
    setSourceView(false);
    requestAnimationFrame(() => body.current?.focus({ preventScroll: true }));
  }

  return (
    <div className="preview-layer">
      <section className="book-preview" aria-label="文件预览">
        <header className="preview-heading">
          <div className="preview-metadata">
            <BookOpen size={15} aria-hidden="true" />
            {current && <span>{shelfLabel(current)}</span>}
            {current && pins && <select aria-label="放置地点" disabled={saving} value={place ?? ""}
              onChange={(event) => onPin(path, event.target.value as Place | "")}>
              <option value="">{place ? "移出地点" : "放置地点"}</option>
              {route.map((key) => <option key={key} value={key}>
                {places[key].name}{pins[key] && key !== place ? " · 替换 " + pins[key] : ""}
              </option>)}
            </select>}
            {pinError && <span role="alert">{pinError}</span>}
          </div>
          <button type="button" className="tool-button" title="关闭预览（Esc）"
            aria-label="关闭预览" ref={closeButton} onClick={onClose}><X size={18} /></button>
          <h2>{linked ? fileName(linked.path) : book.title}</h2>
        </header>
        <div className="preview-files">
          {linked && (
            <button type="button" className="tool-button" aria-label="返回上一份文件" title="返回上一份文件" onClick={goBack}>
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
          )}
          <FileText size={16} aria-hidden="true" />
          <span className="preview-path" title={path}>{path}</span>
          {isMarkdown(path) && (
            <div className="preview-mode" role="group" aria-label="Markdown 显示模式">
              <button type="button" aria-pressed={!sourceView} onClick={() => setSourceView(false)}>阅读</button>
              <button type="button" aria-pressed={sourceView} onClick={() => setSourceView(true)}>源码</button>
            </div>
          )}
        </div>
        <div className="preview-body" tabIndex={0} aria-label="文件正文" key={path} ref={body}>
          <FileContent root={root} path={path} anchor={linked?.anchor ?? ""} sourceView={sourceView} demo={demo}
            knownPaths={knownPaths} onNavigate={navigate} onOpenImage={expandImage} />
        </div>
      </section>
      {expanded && <ImageDialog src={expanded.src} alt={expanded.alt}
        onClose={() => {
          setExpanded(undefined);
          expanded.trigger.focus({ preventScroll: true });
        }} />}
    </div>
  );
}

function FileContent({
  root, path, anchor, demo, sourceView, knownPaths, onNavigate, onOpenImage,
}: {
  root: string;
  path: string;
  anchor: string;
  demo: boolean;
  sourceView: boolean;
  knownPaths: ReadonlySet<string>;
  onNavigate: (path: string, anchor: string) => void;
  onOpenImage: OpenImage;
}) {
  const [preview, setPreview] = useState<FilePreview | ImagePreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [websiteFailed, setWebsiteFailed] = useState(false);
  const readImage = useCallback((target: string) => demo ? readDemoImage(target) : readWorkspaceImage(root, target), [demo, root]);

  const visitWebsite = useCallback((url: string) => {
    setWebsiteFailed(false);
    void openWebsite(url, demo).catch(() => setWebsiteFailed(true));
  }, [demo]);

  useEffect(() => {
    let active = true;
    const request = isImage(path) ? readImage(path) : demo ? readDemoWorkspaceFile(path) : readWorkspaceFile(root, path);
    void request.then((result) => {
      if (active) setPreview(result);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [root, path, demo, readImage]);

  if (failed) return <p className="preview-status" role="alert">无法读取文件内容</p>;
  if (!preview) return <p className="preview-status" role="status">正在读取文件内容</p>;
  if (preview.status === "image") {
    return <PreviewImage src={preview.dataUrl} alt={fileName(path)} onOpen={onOpenImage} />;
  }
  if (preview.status !== "text") return <p className="preview-status" role="status">{unavailable[preview.status]}</p>;
  const markdown = isMarkdown(path);
  return (
    <>
      {websiteFailed && <p className="preview-status" role="alert">无法在浏览器中打开链接</p>}
      {preview.content
        ? markdown && !sourceView
          ? <Suspense fallback={<p className="preview-status" role="status">正在排版 Markdown</p>}>
              <MarkdownPreview path={path} content={preview.content} anchor={anchor} knownPaths={knownPaths}
                readImage={readImage} onOpenImage={onOpenImage} onNavigate={onNavigate} onWebsite={visitWebsite} />
            </Suspense>
          : <pre className={markdown ? "preview-text preview-source" : "preview-text"}>{preview.content}</pre>
        : <p className="preview-status" role="status">这是一个空文件</p>}
      {preview.truncated && <p className="preview-status">文件较长，已显示开头部分</p>}
    </>
  );
}
