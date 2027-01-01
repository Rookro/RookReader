import { dirname, isAbsolute, join, sep } from "@tauri-apps/api/path";

/** Splits off the first component; `rest` starts after its separator. */
const nextComponent = (path: string, separators: RegExp): { component: string; rest: string } => {
  const match = separators.exec(path);
  return match
    ? { component: path.slice(0, match.index), rest: path.slice(match.index + 1) }
    : { component: path, rest: "" };
};

const BACKSLASH = /\\/;
const EITHER = /[\\/]/;

/** What follows a Windows path prefix (`C:`, `\\server\share`, `\\?\…`, `\\.\…`), as Rust parses it. */
const stripWindowsPrefix = (path: string): { rest: string; verbatim: boolean } => {
  if (path.startsWith("\\\\?\\")) {
    let rest = path.slice(4);
    if (rest.startsWith("UNC\\")) {
      rest = nextComponent(rest.slice(4), BACKSLASH).rest; // server
    }
    return { rest: nextComponent(rest, BACKSLASH).rest, verbatim: true };
  }
  if (/^[\\/]{2}\.[\\/]/.test(path)) {
    return { rest: nextComponent(path.slice(4), EITHER).rest, verbatim: false };
  }
  if (/^[\\/]{2}/.test(path)) {
    const server = nextComponent(path.slice(2), EITHER);
    const share = nextComponent(server.rest, EITHER);
    if (server.component !== "" && share.component !== "") {
      return { rest: share.rest, verbatim: false };
    }
    return { rest: path, verbatim: false };
  }
  return { rest: /^[A-Za-z]:/.test(path) ? path.slice(2) : path, verbatim: false };
};

/** Splits a path into its Windows prefix (empty with `/`) and its components. */
const splitPath = (path: string, separator: string): { prefix: string; components: string[] } => {
  const windows = separator === "\\";
  const { rest, verbatim } = windows ? stripWindowsPrefix(path) : { rest: path, verbatim: false };
  // A verbatim path splits only on `\` and keeps `.` as a component.
  const components = rest
    .split(verbatim ? BACKSLASH : windows ? EITHER : "/")
    .filter((component) => component !== "" && (verbatim || component !== "."));
  return { prefix: path.slice(0, path.length - rest.length), components };
};

/**
 * Returns the last component of a path, as Tauri's `basename` (Rust's `Path::file_name`) does,
 * without a round trip to the backend.
 *
 * @param path - The path.
 * @param separator - The platform's separator; `"\\"` also accepts `/` and Windows prefixes.
 * @returns The file or folder name, or `null` for a path with none (a root, or one ending in `..`).
 */
export function fileName(path: string, separator: string = sep()): string | null {
  const last = splitPath(path, separator).components.at(-1);
  return last === undefined || last === "." || last === ".." ? null : last;
}

/**
 * Whether a path names an entry directly inside a folder, judged by the text of the two paths.
 *
 * A trailing separator makes no difference, nor on Windows do `/` for `\` and letter case. A
 * folder reached under another spelling (a mapped drive, a link, `..`) counts as another folder.
 *
 * @param path - The path of the file or folder.
 * @param folder - The path of the folder that may hold it.
 * @param separator - The platform's separator; `"\\"` also accepts `/` and Windows prefixes.
 * @returns `true` when `folder` is the parent of `path`.
 */
export function isDirectlyInFolder(
  path: string,
  folder: string,
  separator: string = sep(),
): boolean {
  const comparable = (prefix: string, components: string[]) => {
    const joined = [prefix.replace(/[\\/]+$/, ""), ...components].join(separator);
    return separator === "\\" ? joined.replaceAll("/", "\\").toLowerCase() : joined;
  };
  const entry = splitPath(path, separator);
  const parent = splitPath(folder, separator);
  return (
    entry.components.length > 0 &&
    comparable(entry.prefix, entry.components.slice(0, -1)) ===
      comparable(parent.prefix, parent.components)
  );
}

/**
 * Turns a typed or pasted path into the full path it names, so that one file always gets the
 * same path: without surrounding white space and quotes, `.`, `..` or a trailing separator, and
 * on Windows with `\` and an upper-case drive letter.
 *
 * @param input - The text as typed.
 * @returns The full path, or `null` when the text is not one, such as a relative path.
 */
export async function toFullPath(input: string): Promise<string | null> {
  const separator = sep();
  const isWindows = separator === "\\";
  let path = input.trim().replace(/^"(.*)"$/, "$1");
  if (path === "") {
    return null;
  }
  if (isWindows) {
    path = path.replaceAll("/", "\\");
  }
  // With the separator, `C:` is the top of the drive rather than the drive's current folder.
  if (!(await isAbsolute(path + separator))) {
    return null;
  }
  // Not `normalize`, which makes `C:\\` of `C:\`.
  const full = await join(path);
  return isWindows ? full.replace(/^[a-z]:/, (drive) => drive.toUpperCase()) : full;
}

/**
 * Returns the folder a path lies in.
 *
 * @param path - The absolute path.
 * @returns The folder, or null for the top of a drive, which Tauri's `dirname` rejects.
 */
export const parentFolder = async (path: string): Promise<string | null> => {
  try {
    return await dirname(path);
  } catch {
    return null;
  }
};
