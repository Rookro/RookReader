import { error } from "@tauri-apps/plugin-log";
import { getPageThumbnail } from "../../../bindings/binaryApi";
import { createCommandError, ErrorCode } from "../../../types/Error";
import { Image } from "../../../types/Image";
import { createBlobUrl } from "./ImageUtils";

/** How long to wait before asking again for an image that could not be made yet. */
const RETRY_MS = 2000;

/** One opening of a book. */
export interface OpenedPages {
  /** The path of the container file. */
  path: string;
  /** The entries; the array itself tells two openings of the same file apart. */
  entries: string[];
}

/** The small image of a page. */
export type PageThumbnail =
  /** There is none yet. */
  | { status: "loading" }
  /** The image, valid until the book is closed. */
  | { status: "loaded"; url: string }
  /** It cannot be made. */
  | { status: "failed" };

/** The small images of the open book's pages. */
export interface PageThumbnails {
  /**
   * Asks for a page's image for as long as the page is on screen.
   *
   * @param book - The book as it is open now.
   * @param index - The page's index in `book.entries`.
   * @param onChange - Called when the page's image changed.
   * @returns Withdraws the page. An image that was made stays.
   */
  announce: (book: OpenedPages, index: number, onChange: () => void) => () => void;
  /**
   * Reads a page's image.
   *
   * @param entries - The entries of the book as it is open now.
   * @param index - The page's index.
   * @returns The image, the same object until it changes.
   */
  get: (entries: string[], index: number) => PageThumbnail;
  /** Lets go of every image; the answer to a request under way is dropped. */
  clear: () => void;
}

const LOADING: PageThumbnail = { status: "loading" };

/** What is kept for one opening of a book. */
interface Session extends OpenedPages {
  images: Map<number, PageThumbnail>;
  /** The pages on screen, each with what to call when its image changed. */
  announced: Map<number, Set<() => void>>;
  /** The pages on screen whose image could not be made yet. */
  unavailable: Set<number>;
  retryTimer: ReturnType<typeof setTimeout> | undefined;
}

/**
 * Creates the store of small page images. It asks the backend for one image at a time, since two
 * at once slow down a page turn, and always for a page that is on screen then: pages scrolled
 * past are never asked for.
 *
 * @returns The store, empty.
 */
export const createPageThumbnails = (): PageThumbnails => {
  let session: Session | null = null;
  let isAsking = false;
  let isScheduled = false;

  const stopRetry = (of: Session) => {
    clearTimeout(of.retryTimer);
    of.retryTimer = undefined;
    of.unavailable.clear();
  };

  const letGo = (of: Session) => {
    stopRetry(of);
    for (const image of of.images.values()) {
      if (image.status === "loaded") {
        URL.revokeObjectURL(image.url);
      }
    }
    // A new map: the answer to a request under way finds that its own is gone.
    of.images = new Map();
  };

  const nextPage = ({ announced, images, unavailable }: Session): number | undefined => {
    const missing = [...announced.keys()].filter((i) => !images.has(i) && !unavailable.has(i));
    return missing.length === 0 ? undefined : Math.min(...missing);
  };

  const askNext = async () => {
    const index = session && nextPage(session);
    if (isAsking || !session || index == null) {
      return;
    }
    isAsking = true;
    const asked = session;
    const { images } = asked;
    let image: PageThumbnail | null = null;
    const postpone = () => {
      if (asked.announced.has(index)) {
        asked.unavailable.add(index);
        asked.retryTimer ??= setTimeout(() => {
          stopRetry(asked);
          schedule();
        }, RETRY_MS);
      }
    };
    try {
      const bytes = await getPageThumbnail(asked.path, asked.entries[index]);
      if (asked.images !== images) {
        // The images were let go of meanwhile.
      } else if (bytes.byteLength === 0) {
        postpone();
      } else {
        image = { status: "loaded", url: createBlobUrl(new Image(bytes)) };
      }
    } catch (e) {
      const { code, message } = createCommandError(e);
      if (asked.images !== images) {
        // As above.
      } else if (code === ErrorCode.bookClosed || code === ErrorCode.bookChanged) {
        // The backend closes a book before the reader hears of the next one.
        postpone();
      } else {
        error(`Failed to load the thumbnail of ${asked.entries[index]}: ${message} (code ${code})`);
        image = { status: "failed" };
      }
    }
    // Before the listeners run, so that one that throws does not stop the images after this one.
    isAsking = false;
    schedule();
    if (image) {
      images.set(index, image);
      for (const onChange of asked.announced.get(index) ?? []) {
        onChange();
      }
    }
  };

  /** Asks once every page that appears in the same moment has been announced. */
  const schedule = () => {
    if (isScheduled) {
      return;
    }
    isScheduled = true;
    queueMicrotask(() => {
      isScheduled = false;
      void askNext();
    });
  };

  return {
    announce: ({ path, entries }, index, onChange) => {
      if (session?.entries !== entries) {
        if (session) {
          letGo(session);
        }
        session = {
          path,
          entries,
          images: new Map(),
          announced: new Map(),
          unavailable: new Set(),
          retryTimer: undefined,
        };
      }
      const { announced, unavailable } = session;
      const own = session;
      const listeners = announced.get(index) ?? new Set();
      listeners.add(onChange);
      announced.set(index, listeners);
      schedule();
      return () => {
        listeners.delete(onChange);
        if (listeners.size > 0) {
          return;
        }
        announced.delete(index);
        unavailable.delete(index);
        if (unavailable.size === 0) {
          stopRetry(own);
        }
      };
    },
    get: (entries, index) =>
      (session?.entries === entries ? session.images.get(index) : undefined) ?? LOADING,
    clear: () => {
      if (!session) {
        return;
      }
      letGo(session);
      for (const listeners of session.announced.values()) {
        for (const onChange of listeners) {
          onChange();
        }
      }
      if (session.announced.size === 0) {
        session = null;
      } else {
        schedule();
      }
    },
  };
};

/** The images of the book open in the reader. */
export const pageThumbnails = createPageThumbnails();
