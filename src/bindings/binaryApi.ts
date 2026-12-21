import { runBinaryCommand } from "./result";

// The binary commands return a raw `tauri::ipc::Response`, which is not in the generated `commands`.

/**
 * Fetches an image from a container in the backend, fitted to the box it is drawn into.
 *
 * @param path The path of the container file.
 * @param entryName The name of the image entry.
 * @param width The width of the box the page is drawn into, in device pixels.
 * @param height The height of the box the page is drawn into, in device pixels.
 * @param generation The reader's display generation; a newer one cancels older queued requests.
 * @returns A promise that resolves to the image data as an ArrayBuffer.
 */
export async function getImage(
  path: string,
  entryName: string,
  width: number,
  height: number,
  generation: number,
): Promise<ArrayBuffer> {
  return runBinaryCommand("get_image", { path, entryName, width, height, generation });
}

/**
 * Fetches a page fitted to its box times `zoom`, for the loupe.
 *
 * At zoom 1 this hits the viewer's cached page and avoids browser downscale moiré.
 *
 * @param path The path of the container file.
 * @param entryName The name of the image entry.
 * @param width The width of the box the page is drawn into, in device pixels.
 * @param height The height of the box the page is drawn into, in device pixels.
 * @param zoom The loupe's magnification factor.
 * @returns A promise that resolves to the image data as an ArrayBuffer.
 */
export async function getImageMagnified(
  path: string,
  entryName: string,
  width: number,
  height: number,
  zoom: number,
): Promise<ArrayBuffer> {
  return runBinaryCommand("get_image_magnified", { path, entryName, width, height, zoom });
}

/**
 * Fetches an image preview from a container in the backend.
 *
 * @param path The path of the container file.
 * @param entryName The name of the image entry.
 * @param width The width of the box the page is drawn into, in device pixels; a page already cached for it needs no preview.
 * @param height The height of the box the page is drawn into, in device pixels.
 * @param generation The reader's display generation; a newer one cancels older queued requests.
 * @returns A promise that resolves to the image data as an ArrayBuffer.
 */
export async function getImagePreview(
  path: string,
  entryName: string,
  width: number,
  height: number,
  generation: number,
): Promise<ArrayBuffer> {
  return runBinaryCommand("get_image_preview", { path, entryName, width, height, generation });
}

/**
 * Reads the EPUB file of the open novel.
 *
 * The backend serves only the novel that is open, so the webview needs no permission to
 * read files itself.
 *
 * @param path The path of the open novel.
 * @returns A promise that resolves to the file's bytes.
 */
export async function readNovelFile(path: string): Promise<ArrayBuffer> {
  return runBinaryCommand("read_novel_file", { path });
}

/**
 * Reads one file of the open novel's EPUB.
 *
 * The backend serves only the novel that is open, so the webview needs no permission to
 * read files itself.
 *
 * @param path The path of the open novel.
 * @param name The file's exact name inside the archive, as `getNovelEntrySizes` lists it.
 * @returns A promise that resolves to the file's uncompressed bytes.
 */
export async function readNovelEntry(path: string, name: string): Promise<ArrayBuffer> {
  return runBinaryCommand("read_novel_entry", { path, name });
}

/**
 * Fetches directory entries from the backend.
 *
 * @param dirPath The path of the directory.
 * @returns A promise that resolves to the data of directory entries.
 */
export async function getEntriesInDir(dirPath: string): Promise<ArrayBuffer> {
  return runBinaryCommand("get_entries_in_dir", { dirPath });
}
