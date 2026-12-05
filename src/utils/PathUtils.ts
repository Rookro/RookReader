import { sep } from "@tauri-apps/api/path";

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

/**
 * Returns the last component of a path, as Tauri's `basename` (Rust's `Path::file_name`) does,
 * without a round trip to the backend.
 *
 * @param path - The path.
 * @param separator - The platform's separator; `"\\"` also accepts `/` and Windows prefixes.
 * @returns The file or folder name, or `null` for a path with none (a root, or one ending in `..`).
 */
export function fileName(path: string, separator: string = sep()): string | null {
  const windows = separator === "\\";
  const { rest, verbatim } = windows ? stripWindowsPrefix(path) : { rest: path, verbatim: false };
  // A verbatim path splits only on `\` and keeps `.` as a component.
  const components = rest
    .split(verbatim ? BACKSLASH : windows ? EITHER : "/")
    .filter((component) => component !== "" && (verbatim || component !== "."));
  const last = components.at(-1);
  return last === undefined || last === "." || last === ".." ? null : last;
}
