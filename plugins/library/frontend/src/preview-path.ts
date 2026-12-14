export function isMarkdown(path: string) {
  return /\.(?:md|markdown|mdx)$/i.test(path);
}

export function isImage(path: string) {
  return /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico)$/i.test(path);
}

export function fileName(path: string) {
  return path.split("/").at(-1) ?? path;
}

export function externalUrl(href: string) {
  if (!/^https?:\/\/[^/\\]/i.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.hostname && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function localLink(from: string, href: string) {
  if (href.startsWith("//") || /^[a-z][a-z\d+.-]*:/i.test(href)) return null;
  const hash = href.indexOf("#");
  const anchor = hash === -1 ? "" : decode(href.slice(hash + 1));
  const path = decode((hash === -1 ? href : href.slice(0, hash)).split("?")[0]);
  if (!path) return { path: from, anchor };
  if (/[\\\u0000-\u001f]/.test(path) || path.startsWith("//")) return null;

  const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      if (part.startsWith(".") || part.includes(":")) return null;
      parts.push(part);
    }
  }
  return parts.length ? { path: parts.join("/"), anchor } : null;
}

export function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}
