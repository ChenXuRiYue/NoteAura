import { ImageOff, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type OpenImage = (src: string, alt: string, trigger: HTMLButtonElement) => void;

export function PreviewImage({ src, alt, onOpen }: { src: string; alt: string; onOpen: OpenImage }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  if (state === "error") return <ImageMessage>{"无法显示图片" + (alt ? "（" + alt + "）" : "")}</ImageMessage>;
  return (
    <span className="preview-image">
      {state === "loading" && <span className="preview-image-message" role="status">正在加载图片</span>}
      <button type="button" className="preview-image-button" hidden={state !== "ready"}
        aria-label={alt ? `放大图片：${alt}` : "放大图片"}
        onClick={(event) => onOpen(src, alt, event.currentTarget)}>
        <img src={src} alt={alt} decoding="async" referrerPolicy="no-referrer"
          onLoad={() => setState("ready")} onError={() => setState("error")} />
        <span className="preview-image-expand"><Maximize2 size={15} aria-hidden="true" />放大</span>
      </button>
      {state === "ready" && alt && <span className="preview-image-caption">{alt}</span>}
    </span>
  );
}

export function ImageMessage({ children }: { children: string }) {
  return <span className="preview-image-message" role="status"><ImageOff size={16} aria-hidden="true" />{children}</span>;
}

export function ImageDialog({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} className="preview-lightbox" aria-label="图片大图"
      onClose={onClose}
      onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <header>
        <span>{alt || "图片预览"}</span>
        <button type="button" aria-label="关闭大图" title="关闭大图（Esc）" autoFocus
          onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
      </header>
      <img src={src} alt={alt} referrerPolicy="no-referrer" />
    </dialog>
  );
}
