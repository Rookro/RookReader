import Add from "@mui/icons-material/Add";
import LocalOfferOutlined from "@mui/icons-material/LocalOfferOutlined";
import SearchOff from "@mui/icons-material/SearchOff";
import { Button, Stack, Typography } from "@mui/material";
import { type KeyboardEvent, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import BookshelfIcon from "../../../components/ui/BookshelfIcon";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { isBareEscape, isComposing } from "../../BookReader/input/guards";
import { setSearchText } from "../slice";
import { setSelectedTag } from "../tagSlice";

/** Props for the BookshelfEmptyState component */
export interface BookshelfEmptyStateProps {
  /** Opens the dialog that adds books. */
  onAddBooks: () => void;
  /** Takes the focus: for `Esc` on the button, or when the button goes away with it. */
  onLeave: () => void;
}

const ICON = { fontSize: 48 } as const;
const ROUND = { borderRadius: 50 } as const;

/** Tells why the grid shows no books, with a button for what to do about it. */
export default function BookshelfEmptyState({ onAddBooks, onLeave }: BookshelfEmptyStateProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const searchText = useAppSelector((state) => state.collection.searchText);
  const isTagged = useAppSelector((state) => state.tag.selectedId !== null);
  const isInSeries = useAppSelector((state) => state.series.selectedId !== null);
  const isInCollection = useAppSelector((state) => state.collection.selectedId !== null);

  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    return () => {
      if (root?.contains(document.activeElement)) {
        onLeave();
      }
    };
  }, [onLeave]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (isBareEscape(e) && !isComposing(e.nativeEvent)) {
      e.preventDefault();
      onLeave();
    }
  };

  const content = () => {
    if (searchText.trim() !== "") {
      return {
        icon: <SearchOff sx={ICON} />,
        sentence: t("bookshelf.no-search-results", { searchText }),
        button: (
          <Button variant="outlined" sx={ROUND} onClick={() => dispatch(setSearchText(""))}>
            {t("bookshelf.clear-search")}
          </Button>
        ),
      };
    }
    if (isTagged) {
      // No Add books: the added books would not have the tag, and not appear.
      return {
        icon: <LocalOfferOutlined sx={ICON} />,
        sentence: t("bookshelf.no-books-tag"),
        hint: t("bookshelf.tag-hint"),
        button: (
          <Button variant="outlined" sx={ROUND} onClick={() => dispatch(setSelectedTag(null))}>
            {t("bookshelf.clear-filter")}
          </Button>
        ),
      };
    }
    const place = isInSeries ? "no-books-series" : isInCollection ? "no-books" : "no-books-all";
    return {
      icon: <BookshelfIcon sx={ICON} />,
      sentence: t(`bookshelf.${place}`),
      hint: t("bookshelf.add-books-hint"),
      button: (
        <Button variant="contained" startIcon={<Add />} sx={ROUND} onClick={onAddBooks}>
          {t("bookshelf.add-books")}
        </Button>
      ),
    };
  };
  const { icon, sentence, hint, button } = content();

  return (
    <Stack
      ref={rootRef}
      onKeyDown={handleKeyDown}
      sx={{
        boxSizing: "border-box",
        minHeight: "100%",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        padding: 2,
        textAlign: "center",
        color: "text.secondary",
      }}
    >
      {icon}
      <Typography variant="h6" sx={{ color: "text.primary", overflowWrap: "anywhere" }}>
        {sentence}
      </Typography>
      {hint && <Typography variant="body2">{hint}</Typography>}
      <Stack sx={{ marginTop: 1 }}>{button}</Stack>
    </Stack>
  );
}
