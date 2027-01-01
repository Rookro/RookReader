import type { DirEntry } from "../../../domain/entities";
import { isNavigableArchiveName } from "../../../utils/ArchivePathUtils";

/** What an entry of the File Navigator is; `other` is a file the backend does not list today. */
export type EntryKind = "folder" | "archive" | "pdf" | "epub" | "other";

/**
 * Tells what an entry is. A folder is a folder whatever its name, such as `a.zip`.
 *
 * @param entry - The entry.
 * @returns Its kind.
 */
export const entryKind = ({ isDirectory, name }: DirEntry): EntryKind => {
  if (isDirectory) {
    return "folder";
  }
  if (isNavigableArchiveName(name)) {
    return "archive";
  }
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) {
    return "pdf";
  }
  return lower.endsWith(".epub") ? "epub" : "other";
};
