import { error } from "@tauri-apps/plugin-log";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { readNovelEntry } from "../../../bindings/binaryApi";
import { CommandError, ErrorCode } from "../../../types/Error";
import { NovelEntryLoader } from "./novelLoader";

vi.mock("@tauri-apps/plugin-log");

const constructed = vi.hoisted(() => ({ options: [] as unknown[] }));
vi.mock("foliate-js/epub.js", () => {
  class EPUB {
    constructor(options: unknown) {
      constructed.options.push(options);
    }
    async init() {
      return this;
    }
  }
  return { EPUB };
});

const encode = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("NovelEntryLoader", () => {
  const onReadError = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    constructed.options = [];
    vi.mocked(api.getNovelEntrySizes).mockResolvedValue({
      "META-INF/container.xml": 3,
      "OEBPS/c1.xhtml": 7,
      "OEBPS/p.png": 4,
    });
  });

  const opened = async () => {
    const loader = new NovelEntryLoader("novel.epub", onReadError);
    await loader.open();
    return loader;
  };

  it("answers an unlisted name with null and no backend call", async () => {
    const loader = await opened();

    expect(await loader.loadText("META-INF/encryption.xml")).toBeNull();
    expect(await loader.loadBlob("META-INF/encryption.xml")).toBeNull();
    expect(readNovelEntry).not.toHaveBeenCalled();
  });

  it("treats constructor as an unlisted name", async () => {
    const loader = await opened();

    expect(loader.getSize("constructor")).toBe(0);
    expect(await loader.loadText("constructor")).toBeNull();
    expect(readNovelEntry).not.toHaveBeenCalled();
  });

  it("decodes text and wraps bytes in a typed Blob", async () => {
    vi.mocked(readNovelEntry).mockImplementation(async (_path, name) =>
      name === "OEBPS/c1.xhtml" ? encode("<html/>") : encode("png!"),
    );
    const loader = await opened();

    expect(await loader.loadText("OEBPS/c1.xhtml")).toBe("<html/>");
    const typed = await loader.loadBlob("OEBPS/p.png", "image/png");
    expect(typed?.type).toBe("image/png");
    expect(await typed?.text()).toBe("png!");
    const untyped = await loader.loadBlob("OEBPS/p.png");
    expect(untyped?.type).toBe("");
    expect(readNovelEntry).toHaveBeenCalledWith("novel.epub", "OEBPS/p.png");
  });

  it("answers EntryNotFound with null", async () => {
    vi.mocked(readNovelEntry).mockRejectedValue(new CommandError(ErrorCode.entryNotFound));
    const loader = await opened();

    expect(await loader.loadText("OEBPS/c1.xhtml")).toBeNull();
    expect(onReadError).not.toHaveBeenCalled();
    expect(loader.lastError).toBeNull();
  });

  it("records, logs and reports any other read error", async () => {
    const failure = new CommandError(ErrorCode.io);
    vi.mocked(readNovelEntry).mockRejectedValue(failure);
    const loader = await opened();

    await expect(loader.loadBlob("OEBPS/p.png")).rejects.toBe(failure);
    expect(onReadError).toHaveBeenCalledTimes(1);
    expect(onReadError).toHaveBeenCalledWith(failure);
    expect(loader.lastError).toBe(failure);
    expect(error).toHaveBeenCalled();
  });

  it("does not report a book that changed", async () => {
    vi.mocked(readNovelEntry).mockRejectedValue(new CommandError(ErrorCode.bookChanged));
    const loader = await opened();

    await expect(loader.loadText("OEBPS/c1.xhtml")).rejects.toBeInstanceOf(CommandError);
    expect(onReadError).not.toHaveBeenCalled();
    expect(loader.lastError).toBeNull();
  });

  it("creates nothing after dispose", async () => {
    const read = deferred<ArrayBuffer>();
    vi.mocked(readNovelEntry).mockReturnValueOnce(read.promise);
    const loader = await opened();
    const blob = loader.loadBlob("OEBPS/p.png");

    loader.dispose();
    read.resolve(encode("png!"));

    await expect(blob).rejects.toThrow("novel loader disposed");
    await expect(loader.loadText("OEBPS/c1.xhtml")).rejects.toThrow("novel loader disposed");
    expect(readNovelEntry).toHaveBeenCalledTimes(1);
    expect(onReadError).not.toHaveBeenCalled();
  });

  it("does not report a read that fails after dispose", async () => {
    const read = deferred<ArrayBuffer>();
    vi.mocked(readNovelEntry).mockReturnValueOnce(read.promise);
    const loader = await opened();
    const text = loader.loadText("OEBPS/c1.xhtml");

    loader.dispose();
    read.reject(new CommandError(ErrorCode.io));

    await expect(text).rejects.toThrow("novel loader disposed");
    expect(onReadError).not.toHaveBeenCalled();
    expect(loader.lastError).toBeNull();
  });

  it("open builds an EPUB from the loader", async () => {
    const loader = new NovelEntryLoader("novel.epub", onReadError);

    const book = await loader.open();

    expect(constructed.options).toHaveLength(1);
    expect(book).toBeDefined();
    const options = constructed.options[0] as { getSize: (name: string) => number };
    expect(options.getSize("OEBPS/c1.xhtml")).toBe(7);
    expect(api.getNovelEntrySizes).toHaveBeenCalledWith("novel.epub");
  });
});
