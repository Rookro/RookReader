import { error } from "@tauri-apps/plugin-log";
import { EPUB } from "foliate-js/epub.js";
import type { Book } from "foliate-js/view.js";
import { api } from "../../../bindings/api";
import { readNovelEntry } from "../../../bindings/binaryApi";
import { CommandError, ErrorCode } from "../../../types/Error";

/** Why a read of a disposed loader fails: its book is gone, so nothing is created or reported. */
const DISPOSED = "novel loader disposed";

/**
 * Loads an open novel's files from the backend one at a time, for foliate-js's `EPUB`.
 *
 * Only the files the reader shows are read, instead of the whole EPUB. The loader also
 * keeps what foliate-js does not tell the reader: the last read error, which foliate-js
 * swallows when a section fails to load.
 */
export class NovelEntryLoader {
  readonly #path: string;
  readonly #onReadError: (error: CommandError) => void;
  #sizes = new Map<string, number>();
  #lastError: CommandError | null = null;
  #disposed = false;

  /**
   * @param path - The path of the open novel.
   * @param onReadError - Called for every read that fails for a reason other than a
   *   missing file or a closed book.
   */
  constructor(path: string, onReadError: (error: CommandError) => void) {
    this.#path = path;
    this.#onReadError = onReadError;
  }

  /**
   * Fetches the novel's file list and builds the book with foliate-js's `EPUB`.
   *
   * @returns The book, ready to be opened in a view.
   */
  async open(): Promise<Book> {
    const sizes = await api.getNovelEntrySizes(this.#path);
    this.#sizes = new Map(
      Object.entries(sizes).filter((entry): entry is [string, number] => entry[1] !== undefined),
    );
    return new EPUB(this).init();
  }

  /** The last read error passed to `onReadError`, or null. */
  get lastError(): CommandError | null {
    return this.#lastError;
  }

  /** Stops all reads: reads still in flight reject and create nothing. */
  dispose(): void {
    this.#disposed = true;
  }

  // Arrow properties: `EPUB` copies these off the loader and calls them on itself.

  /** A file's text, or null when the novel has no such file. */
  readonly loadText = async (name: string): Promise<string | null> => {
    const bytes = await this.#read(name);
    return bytes === null ? null : new TextDecoder("utf-8").decode(bytes);
  };

  /** A file's bytes as a Blob of `type`, or null when the novel has no such file. */
  readonly loadBlob = async (name: string, type?: string): Promise<Blob | null> => {
    const bytes = await this.#read(name);
    return bytes === null ? null : new Blob([bytes], type ? { type } : {});
  };

  /** A file's uncompressed size, or 0 when the novel has no such file. */
  readonly getSize = (name: string): number => this.#sizes.get(name) ?? 0;

  async #read(name: string): Promise<ArrayBuffer | null> {
    if (this.#disposed) {
      throw new Error(DISPOSED);
    }
    if (!this.#sizes.has(name)) {
      return null;
    }
    try {
      const bytes = await readNovelEntry(this.#path, name);
      if (this.#disposed) {
        throw new Error(DISPOSED);
      }
      return bytes;
    } catch (e) {
      if (this.#disposed) {
        throw new Error(DISPOSED);
      }
      if (e instanceof CommandError) {
        if (e.code === ErrorCode.entryNotFound) {
          return null;
        }
        if (e.code !== ErrorCode.bookChanged) {
          this.#lastError = e;
          error(`Failed to read ${name} of the novel ${this.#path}: ${e.message}`);
          this.#onReadError(e);
        }
      }
      throw e;
    }
  }
}
