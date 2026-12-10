import Bookmark from "@mui/icons-material/Bookmark";
import BookmarkBorder from "@mui/icons-material/BookmarkBorder";
import { IconButton } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppSelector } from "../../../store/store";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { selectCurrentBookmark, selectIsBookmarkListReady } from "../bookmarkSlice";
import { useToggleBookmark } from "../hooks/useToggleBookmark";

/**
 * The toolbar button that adds or removes the bookmark at the current position.
 *
 * Kept apart from the toolbar so that a page turn re-renders only this button, and only
 * when the position's bookmark state changes.
 */
export default function BookmarkToggleButton() {
  const { t } = useTranslation();
  const isReady = useAppSelector(selectIsBookmarkListReady);
  const isBookmarked = useAppSelector((state) => selectCurrentBookmark(state) !== undefined);
  const toggleBookmark = useToggleBookmark();
  const hint = useShortcutHint({ scope: "reader", command: "toggleBookmark" });

  return (
    <Tooltip
      title={hint.tooltip(
        isBookmarked ? t("book-reader.remove-bookmark") : t("book-reader.add-bookmark"),
      )}
      describeChild
    >
      <span>
        <IconButton
          onClick={toggleBookmark}
          disabled={!isReady}
          aria-label="toggle-bookmark"
          aria-keyshortcuts={isReady ? hint.aria : undefined}
        >
          {isBookmarked ? <Bookmark /> : <BookmarkBorder />}
        </IconButton>
      </span>
    </Tooltip>
  );
}
