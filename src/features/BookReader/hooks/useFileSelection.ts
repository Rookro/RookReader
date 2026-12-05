import { basename } from "@tauri-apps/api/path";
import { useEffect } from "react";

/**
 * Custom hook to find the name of the open book, which the file list selects.
 *
 * @param currentFile The open book's path, or `undefined` when no book is open.
 * @param setSelectedName The function to set the selected entry's name; `null` when no book
 * is open.
 */
export function useFileSelection(
  currentFile: string | undefined,
  setSelectedName: (name: string | null) => void,
) {
  useEffect(() => {
    let cancelled = false;
    const initSelected = async () => {
      if (!currentFile) {
        if (!cancelled) {
          setSelectedName(null);
        }
        return;
      }

      const fileName = await basename(currentFile);

      if (!cancelled) {
        setSelectedName(fileName);
      }
    };

    initSelected();

    return () => {
      cancelled = true;
    };
  }, [currentFile, setSelectedName]);
}
