export interface FileEntry {
  path: string;
  name: string;
}

export const BOOKS_PER_SHELF = 16;
export const SHELVES_PER_CASE = 4;
export const CASES_PER_BAY = 4;
const BOOKS_PER_CASE = BOOKS_PER_SHELF * SHELVES_PER_CASE;
export const BOOKS_PER_BAY = BOOKS_PER_CASE * CASES_PER_BAY;

const spineColors = [0x994939, 0x395e72, 0xb47a3e, 0x507264, 0x75394a, 0xd7c59f, 0x293f52, 0x7d553a, 0x475263, 0x9f613e, 0x3e6e72, 0x81323b, 0x636b48];

export type Book = FileEntry & {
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

const pathOrder = new Intl.Collator("zh-CN", { numeric: true });

export function modelFiles(entries: readonly FileEntry[]): Book[] {
  return [...new Map(entries.map((entry) => [entry.path, entry])).values()]
    .sort((a, b) => pathOrder.compare(a.path, b.path))
    .map((entry, index) => {
      let hash = 0;
      for (let i = 0; i < entry.path.length; i++) hash = (Math.imul(hash, 31) + entry.path.charCodeAt(i)) >>> 0;
      return {
        ...entry,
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

export function shelfLabel(book: Book) {
  return `${book.bookcase + 1} 号书架 · 第 ${book.shelf + 1} 层`;
}
