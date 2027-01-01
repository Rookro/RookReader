import Bookmark from "@mui/icons-material/Bookmark";
import BookmarkBorder from "@mui/icons-material/BookmarkBorder";
import { IconButton } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppSelector } from "../../../store/store";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { selectCanToggleBookmark, selectShownBookmarks } from "../bookmarkSlice";
import { useToggleBookmark } from "../hooks/useToggleBookmark";

/**
 * The toolbar button that adds a bookmark, or removes the ones on the screen.
 *
 * Kept apart from the toolbar so that a page turn re-renders only this button, and only
 * when its icon changes.
 */
export default function BookmarkToggleButton() {
  const { t } = useTranslation();
  const canToggle = useAppSelector(selectCanToggleBookmark);
  const isBookmarked = useAppSelector((state) => selectShownBookmarks(state).length > 0);
  const toggleBookmark = useToggleBookmark();
  const hint = useShortcutHint({ scope: "reader", command: "toggleBookmark" });

  const label = isBookmarked ? t("book-reader.remove-bookmark") : t("book-reader.add-bookmark");

  return (
    <Tooltip title={hint.tooltip(label)} describeChild>
      <span>
        <IconButton
          onClick={toggleBookmark}
          disabled={!canToggle}
          aria-label={label}
          aria-keyshortcuts={canToggle ? hint.aria : undefined}
        >
          {isBookmarked ? <Bookmark /> : <BookmarkBorder />}
        </IconButton>
      </span>
    </Tooltip>
  );
}
