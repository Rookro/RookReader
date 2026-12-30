import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch } from "../../../store/store";
import { toggleCurrentBookmark } from "../bookmarkSlice";

/**
 * Adds a bookmark at the reader's current position, or removes the ones on the screen.
 *
 * Subscribes to nothing: the position is read when the toggle runs, so callers do not
 * re-render on page turns.
 *
 * @returns The toggle, which does nothing until the open book's bookmarks have loaded, and tells
 *   what it did once that is saved (see `toggleCurrentBookmark`).
 */
export const useToggleBookmark = (): (() => Promise<"added" | "removed" | null>) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return useCallback(
    () =>
      dispatch(
        toggleCurrentBookmark((page) => t("book-reader.bookmark.default-page-name", { page })),
      ),
    [dispatch, t],
  );
};
