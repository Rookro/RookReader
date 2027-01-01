import { useCallback, useSyncExternalStore } from "react";
import { useViewShown } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import { selectIsSidePaneHidden } from "../../SidePane/selectors";
import { type PageThumbnail, pageThumbnails } from "../utils/pageThumbnails";

const noop = () => {};
const FAILED: PageThumbnail = { status: "failed" };

/**
 * The small image of a page of the open book, asked for while the side pane is shown.
 *
 * @param index - The page's index; one the book does not have is never asked for and has failed.
 * @returns The image, or that it is loading or has failed.
 */
export const usePageThumbnail = (index: number): PageThumbnail => {
  const path = useAppSelector((state) => state.reader.history[state.reader.historyIndex]);
  const entries = useAppSelector((state) => state.reader.entries);
  const isPaneHidden = useAppSelector(selectIsSidePaneHidden);
  const isShown = useViewShown() && !isPaneHidden;
  const isAsked = isShown && path !== undefined && entries[index] !== undefined;

  const subscribe = useCallback(
    (onChange: () => void) =>
      isAsked ? pageThumbnails.announce({ path, entries }, index, onChange) : noop,
    [isAsked, path, entries, index],
  );
  const isMissing = entries.length > 0 && entries[index] === undefined;
  return useSyncExternalStore(subscribe, () =>
    isMissing ? FAILED : pageThumbnails.get(entries, index),
  );
};
