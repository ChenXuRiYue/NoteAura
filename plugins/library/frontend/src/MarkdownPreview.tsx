import { findAndReplace } from "mdast-util-find-and-replace";
import type { Root } from "mdast";
import { memo, useEffect, useRef, useState } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import rehypeSlug from "rehype-slug";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";

import type { ImagePreview } from "./host";
import { ImageMessage, PreviewImage, type OpenImage } from "./ImagePreview";
import { encodePath, externalUrl, fileName, isImage, localLink } from "./preview-path";

const wikiPrefix = "note-wiki:";
const headingPrefix = "note-heading-";

function remarkWikiLinks() {
  return (tree: Root) => {
    findAndReplace(tree, [/(!)?\[\[([^\]\n]+)\]\]/g, (match, embed, value: string) => {
      const [target, alias] = value.split("|", 2);
      const hash = target.indexOf("#");
      const path = (hash === -1 ? target : target.slice(0, hash)).trim();
      const anchor = hash === -1 ? "" : "#" + encodeURIComponent(target.slice(hash + 1));
      if (!path && !anchor) return match;
      const url = wikiPrefix + encodePath(path) + anchor;
      if (embed && isImage(path)) {
        return { type: "image", url, alt: alias && !/^\d+(?:x\d+)?$/.test(alias) ? alias : fileName(path) };
      }
      return { type: "link", url, children: [{ type: "text", value: alias || target }] };
    }], { ignore: ["link", "linkReference"] });
  };
}

function markdownUrl(url: string) {
  return url.startsWith(wikiPrefix) ? url : defaultUrlTransform(url);
}

function resolveTarget(from: string, href: string, paths: ReadonlySet<string>) {
  if (!href.startsWith(wikiPrefix)) return localLink(from, href);
  const target = href.slice(wikiPrefix.length);
  const relative = localLink(from, target);
  if (!relative || target.startsWith("#") || target.startsWith(".")) return relative;
  const withExtension = (path: string) => /\.[^/]+$/.test(path) ? path : path + ".md";
  const sibling = withExtension(relative.path);
  if (paths.has(sibling)) return { ...relative, path: sibling };
  const rooted = localLink(from, "/" + target);
  if (!rooted) return { ...relative, path: sibling };
  const rootPath = withExtension(rooted.path);
  if (paths.has(rootPath)) return { ...relative, path: rootPath };
  let match: string | undefined;
  for (const path of paths) {
    if (!path.endsWith("/" + rootPath)) continue;
    if (match) return { ...relative, path: sibling };
    match = path;
  }
  return { ...relative, path: match ?? sibling };
}

type MarkdownProps = {
  path: string;
  content: string;
  anchor: string;
  knownPaths: ReadonlySet<string>;
  readImage: (path: string) => Promise<ImagePreview>;
  onOpenImage: OpenImage;
  onNavigate: (path: string, anchor: string) => void;
  onWebsite: (url: string) => void;
};

function MarkdownPreview({
  path, content, anchor, knownPaths, readImage, onOpenImage, onNavigate, onWebsite,
}: MarkdownProps) {
  const article = useRef<HTMLElement>(null);

  function scrollToAnchor(value: string) {
    const root = article.current;
    const candidates = [value, headingPrefix + value, headingPrefix + value.toLowerCase().replaceAll(" ", "-")];
    const target = candidates.map((id) => root?.querySelector("#" + CSS.escape(id))).find(Boolean);
    target?.scrollIntoView({ block: "start", inline: "nearest" });
  }

  useEffect(() => { if (anchor) scrollToAnchor(anchor); }, [anchor, content]);

  return (
    <article className="preview-markdown" ref={article}>
      <Markdown
        remarkPlugins={[remarkFrontmatter, remarkGfm, remarkWikiLinks]}
        rehypePlugins={[[rehypeSlug, { prefix: headingPrefix }]]}
        skipHtml
        urlTransform={markdownUrl}
        components={{
          table: ({ node: _node, children, ...props }) => (
            <div className="preview-table"><table {...props}>{children}</table></div>
          ),
          a: ({ node, href, children, title }) => {
            if (node?.children.some((child) => child.type === "element" && child.tagName === "img")) {
              return <>{children}</>;
            }
            if (!href) return <span>{children}</span>;
            const website = externalUrl(href);
            if (website) {
              return <a href={website} title={title} target="_blank" rel="noreferrer"
                onClick={(event) => { event.preventDefault(); onWebsite(website); }}>{children}</a>;
            }
            const target = resolveTarget(path, href, knownPaths);
            if (!target) return <span>{children}</span>;
            return (
              <a href={target.anchor ? "#" + encodeURIComponent(target.anchor) : "#"} title={title}
                onClick={(event) => {
                  event.preventDefault();
                  if (target.path !== path) onNavigate(target.path, target.anchor);
                  else if (target.anchor) scrollToAnchor(target.anchor);
                }}>{children}</a>
            );
          },
          img: ({ src, alt }) => {
            const text = alt || "";
            if (typeof src !== "string" || !src) return <ImageMessage>图片地址无效</ImageMessage>;
            const website = externalUrl(src);
            if (website) return <RemoteImage key={website} src={website} alt={text} onOpen={onOpenImage} />;
            const target = resolveTarget(path, src, knownPaths);
            if (!target || !isImage(target.path)) return <ImageMessage>无法预览此图片</ImageMessage>;
            const root = src.startsWith(wikiPrefix) ? localLink(path, "/" + src.slice(wikiPrefix.length))?.path : undefined;
            return <LocalImage key={target.path} path={target.path} fallback={root} alt={text}
              readImage={readImage} onOpen={onOpenImage} />;
          },
        }}>
        {content}
      </Markdown>
    </article>
  );
}

export default memo(MarkdownPreview);

function RemoteImage({ src, alt, onOpen }: { src: string; alt: string; onOpen: OpenImage }) {
  const [enabled, setEnabled] = useState(false);
  return enabled ? <PreviewImage src={src} alt={alt} onOpen={onOpen} /> : (
    <button type="button" className="preview-image-message preview-remote-image" onClick={() => setEnabled(true)}>
      加载外部图片{alt ? " · " + alt : ""}
    </button>
  );
}

function LocalImage({
  path, fallback, alt, readImage, onOpen,
}: { path: string; fallback?: string; alt: string; readImage: MarkdownProps["readImage"]; onOpen: OpenImage }) {
  const [preview, setPreview] = useState<ImagePreview>();
  const frame = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void readImage(path).then((result) => {
        if (active && result.status === "missing" && fallback && fallback !== path) return readImage(fallback);
        return result;
      }).then(
        (result) => { if (active) setPreview(result); },
        () => { if (active) setPreview({ status: "unsupported" }); },
      );
    }, { rootMargin: "220px" });
    observer.observe(node);
    return () => { active = false; observer.disconnect(); };
  }, [path, fallback, readImage]);

  if (preview?.status === "image") return <PreviewImage src={preview.dataUrl} alt={alt} onOpen={onOpen} />;
  if (preview) {
    const reason = { missing: "找不到图片", too_large: "图片超过 12 MiB", unsupported: "无法读取图片" }[preview.status];
    return <ImageMessage>{reason + " · " + (alt || fileName(path))}</ImageMessage>;
  }
  return <span className="preview-image-message" role="status" ref={frame}>正在加载图片{alt ? " · " + alt : ""}</span>;
}
