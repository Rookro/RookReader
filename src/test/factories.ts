import { vi } from "vitest";
import type {
  Bookmark,
  BookWithState,
  Collection,
  DirEntry,
  Series,
  Tag,
} from "../domain/entities";
import type { BookshelfActions } from "../features/Bookshelf/components/BookshelfActionsContext";
import type { ShortcutSettings } from "../types/AppSettings";

/** The reader overrides of **Click to turn pages: By side of the page**, with the other defaults. */
export const BY_SIDE_READER_SHORTCUTS: ShortcutSettings["reader"] = {
  pageLeft: ["ArrowLeft", "MouseLeft@left"],
  pageRight: ["ArrowRight", "MouseLeft@right"],
  nextPage: ["Space", "PageDown", "ArrowDown"],
};

/**
 * Creates a mock BookWithState object for testing.
 */
export const createMockBookWithState = (overrides?: Partial<BookWithState>): BookWithState => ({
  id: 1,
  displayName: "Mock Book",
  filePath: "/path/to/mock-book.zip",
  itemType: "file",
  totalPages: 100,
  createdAt: "2026-03-01T15:30:00Z",
  isSpreadShifted: false,
  landscapeBits: null,
  readingDirection: null,
  lastReadPageIndex: 0,
  lastOpenedAt: "2026-03-18T12:00:00Z",
  cfi: null,
  progress: null,
  seriesId: null,
  seriesOrder: null,
  thumbnailPath: null,
  tagIds: [],
  ...overrides,
});

/**
 * Creates a mock Collection object for testing.
 */
export const createMockCollection = (overrides?: Partial<Collection>): Collection => ({
  id: 1,
  name: "Mock Collection",
  iconId: "folder",
  createdAt: "2026-03-18T12:00:00Z",
  ...overrides,
});

/**
 * Creates a mock Bookmark object for testing.
 */
export const createMockBookmark = (overrides?: Partial<Bookmark>): Bookmark => ({
  id: 1,
  bookId: 1,
  name: "Mock Bookmark",
  pageIndex: 0,
  cfi: null,
  createdAt: "2026-03-01T15:30:00Z",
  ...overrides,
});

/**
 * Creates a mock Tag object for testing.
 */
export const createMockTag = (overrides?: Partial<Tag>): Tag => ({
  id: 1,
  name: "Mock Tag",
  colorCode: "#ff0000",
  ...overrides,
});

/**
 * Creates a mock Series object for testing.
 */
export const createMockSeries = (overrides?: Partial<Series>): Series => ({
  id: 1,
  name: "Mock Series",
  createdAt: "2026-03-01T15:30:00Z",
  ...overrides,
});

/**
 * Creates a mock DirEntry object for testing.
 */
export const createMockDirEntry = (overrides?: Partial<DirEntry>): DirEntry => ({
  name: "mock-entry.zip",
  isDirectory: false,
  lastModified: Date.parse("2026-03-18T12:00:00Z"),
  ...overrides,
});

/**
 * Encodes a directory listing as the backend sends it.
 *
 * @param hasPages - Whether images lie directly in the folder.
 * @param entries - The listed folders and books.
 * @returns The bytes of the listing.
 */
export const listingBytes = (hasPages: boolean, entries: DirEntry[]): ArrayBuffer => {
  const bytes = [Number(hasPages)];
  for (const { isDirectory, name, lastModified } of entries) {
    const nameBytes = new TextEncoder().encode(name);
    const numbers = new DataView(new ArrayBuffer(12));
    numbers.setUint32(0, nameBytes.length);
    numbers.setBigUint64(4, BigInt(lastModified));
    const encoded = new Uint8Array(numbers.buffer);
    bytes.push(Number(isDirectory), ...encoded.slice(0, 4), ...nameBytes, ...encoded.slice(4));
  }
  return Uint8Array.from(bytes).buffer;
};

/**
 * Builds bookshelf actions whose every entry is a mock.
 *
 * @param overrides - Entries to replace.
 * @returns The actions.
 */
export const createMockBookshelfActions = (
  overrides?: Partial<BookshelfActions>,
): BookshelfActions => ({
  openDialog: vi.fn(),
  openEditSeriesOrderDialog: vi.fn(),
  openRenameSeriesDialog: vi.fn(),
  openBookMenu: vi.fn(),
  openSeriesMenu: vi.fn(),
  ...overrides,
});
