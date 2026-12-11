import { BookOpen, FileText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { readDemoVersionFile, readDemoVersionFiles, readDemoWorkspaceFile } from "./demo";
import { readVersionFile, readVersionFiles, readWorkspaceFile, type FilePreview } from "./host";
import { formatVersionTime, shelfLabel, type Book } from "./model";

const unavailable = {
  missing: "找不到文件内容",
  unsupported: "此文件无法以文本预览",
  too_large: "文件太大，无法预览",
};

export function BookPreview({
  book, root, demo, onClose,
}: {
  book: Book;
  root: string;
  demo: boolean;
  onClose: () => void;
}) {
  const [files, setFiles] = useState<string[] | null>(null);
  const [filesFailed, setFilesFailed] = useState(false);
  const [selectedPath, setSelectedPath] = useState("");
  const closeButton = useRef<HTMLButtonElement>(null);
  const path = book.kind === "file" ? book.path
    : selectedPath || files?.find((name) => /\.(md|markdown|mdx)$/i.test(name)) || files?.[0];

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (book.kind === "file") return;
    let active = true;
    const request = demo ? readDemoVersionFiles() : readVersionFiles(book.id);
    void request.then((paths) => {
      if (active) setFiles(paths);
    }).catch(() => {
      if (active) setFilesFailed(true);
    });
    return () => { active = false; };
  }, [book.id, book.kind, demo]);

  return (
    <div className="preview-layer">
      <section className="book-preview" aria-label="文件预览">
        <header className="preview-heading">
          <div className="preview-metadata">
            <BookOpen size={15} aria-hidden="true" />
            <span>{shelfLabel(book)}</span>
            {book.kind === "version" && <time dateTime={book.time}>{formatVersionTime(book.time)}</time>}
          </div>
          <button type="button" className="tool-button" title="关闭预览（Esc）"
            aria-label="关闭预览" ref={closeButton} onClick={onClose}><X size={18} /></button>
          <h2>{book.title}</h2>
        </header>
        {path && (
          <div className="preview-files">
            <FileText size={16} aria-hidden="true" />
            {files && files.length > 1 ? (
              <select aria-label="切换预览文件" value={path} onChange={(event) => setSelectedPath(event.target.value)}>
                {files.map((file) => <option key={file} value={file}>{file}</option>)}
              </select>
            ) : <span title={path}>{path}</span>}
          </div>
        )}
        <div className="preview-body" tabIndex={0} aria-label="文件正文" key={path}>
          {book.kind === "version" && book.description && <p className="preview-description">{book.description}</p>}
          {path ? <FileContent versionId={book.kind === "version" ? book.id : null} root={root} path={path} demo={demo} />
            : <p className="preview-status" role={filesFailed ? "alert" : "status"}>
              {filesFailed ? "无法读取文件列表" : files ? "这个版本没有可列出的文件" : "正在读取文件列表"}
            </p>}
        </div>
      </section>
    </div>
  );
}

function FileContent({ versionId, root, path, demo }: { versionId: string | null; root: string; path: string; demo: boolean }) {
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const request = versionId === null
      ? (demo ? readDemoWorkspaceFile(path) : readWorkspaceFile(root, path))
      : (demo ? readDemoVersionFile(versionId, path) : readVersionFile(versionId, path));
    void request.then((result) => {
      if (active) setPreview(result);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [versionId, root, path, demo]);

  if (failed) return <p className="preview-status" role="alert">无法读取文件内容</p>;
  if (!preview) return <p className="preview-status" role="status">正在读取文件内容</p>;
  if (preview.status !== "text") return <p className="preview-status" role="status">{unavailable[preview.status]}</p>;
  return (
    <>
      {preview.removed && <p className="preview-status">文件已移除，以下是上一版内容</p>}
      {preview.content
        ? <pre className="preview-text">{preview.content}</pre>
        : <p className="preview-status" role="status">这是一个空文件</p>}
      {preview.truncated && <p className="preview-status">文件较长，已显示开头部分</p>}
    </>
  );
}
