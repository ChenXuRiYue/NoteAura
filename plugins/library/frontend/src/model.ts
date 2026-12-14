export interface VersionEntry {
  id: string;
  message: string;
  time: string;
}

export interface FileEntry {
  path: string;
  name: string;
}

export type CatalogMode = "files" | "versions";

export const BOOKS_PER_SHELF = 16;
export const SHELVES_PER_CASE = 4;
export const CASES_PER_BAY = 4;
const BOOKS_PER_CASE = BOOKS_PER_SHELF * SHELVES_PER_CASE;
export const BOOKS_PER_BAY = BOOKS_PER_CASE * CASES_PER_BAY;

const spineColors = [0x994939, 0x395e72, 0xb47a3e, 0x507264, 0x75394a, 0xd7c59f, 0x293f52, 0x7d553a, 0x475263, 0x9f613e, 0x3e6e72, 0x81323b, 0x636b48];

type BookContent =
  | ({ kind: "version"; description: string } & VersionEntry)
  | ({ kind: "file"; id: string } & FileEntry);

export type Book = BookContent & {
  title: string;
  bookcase: number;
  shelf: number;
  slot: number;
  color: number;
};

function shelfPosition(index: number) {
  return {
    bookcase: Math.floor(index / BOOKS_PER_CASE),
    shelf: Math.floor(index / BOOKS_PER_SHELF) % SHELVES_PER_CASE,
    slot: index % BOOKS_PER_SHELF,
  };
}

export function modelVersions(entries: readonly VersionEntry[]): Book[] {
  const sorted = [...new Map(entries.map((entry) => [entry.id, entry])).values()]
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time) || a.id.localeCompare(b.id));
  return sorted.map((entry, index) => {
    const [subject, ...body] = entry.message.trim().split(/\r?\n/);
    const month = new Date(entry.time).getMonth();
    return {
      ...entry,
      kind: "version",
      title: subject || "未命名版本",
      description: body.join("\n").trim(),
      ...shelfPosition(index),
      color: spineColors[(month + index % 5) % spineColors.length] ?? spineColors[0],
    };
  });
}

const pathOrder = new Intl.Collator("zh-CN", { numeric: true });

export function modelFiles(entries: readonly FileEntry[]): Book[] {
  return [...new Map(entries.map((entry) => [entry.path, entry])).values()]
    .sort((a, b) => pathOrder.compare(a.path, b.path))
    .map((entry, index) => {
      let hash = 0;
      for (let i = 0; i < entry.path.length; i++) hash = (Math.imul(hash, 31) + entry.path.charCodeAt(i)) >>> 0;
      return {
        ...entry,
        kind: "file",
        id: entry.path,
        title: entry.name,
        ...shelfPosition(index),
        color: spineColors[hash % spineColors.length],
      };
    });
}

export function parentFolder(path: string) {
  const index = path.lastIndexOf("/");
  return index < 0 ? "根目录" : path.slice(0, index);
}

export function formatVersionTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间未知";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function shelfLabel(book: Book) {
  return `${book.bookcase + 1} 号书架 · 第 ${book.shelf + 1} 层`;
}
