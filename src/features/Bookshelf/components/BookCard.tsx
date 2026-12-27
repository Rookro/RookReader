import MenuBook from "@mui/icons-material/MenuBook";
import {
  alpha,
  Box,
  Card,
  CardContent,
  Chip,
  LinearProgress,
  Stack,
  type TooltipProps,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import AutoScrollTypography from "../../../components/ui/AutoScrollTypography/AutoScrollTypography";
import Tooltip from "../../../components/ui/Tooltip";
import type { BookWithState, Tag } from "../../../domain/entities";
import { usePointedPart } from "../../../hooks/usePointedPart";
import { useRowTooltip } from "../../../hooks/useRowTooltip";
import { useAppSelector } from "../../../store/store";
import { selectIsBookSelected } from "../selectors";
import { useBookshelfActions } from "./BookshelfActionsContext";
import CardClickArea from "./CardClickArea";
import CoverImage from "./CoverImage";
import { focusRingShadow } from "./focusRing";
import SelectionMark from "./SelectionMark";
import TagDots, { type CardSize, dotCount, TagNames } from "./TagDots";

/** How many tags the keyboard's tooltip names. */
const KEYBOARD_TAG_NAMES = 6;

export interface BookCardProps {
  /** The book to display */
  book: BookWithState;
  /** The list of tags to display */
  tags: Tag[];
  /** The size of the card */
  size: CardSize;
  /** Whether to enable automatic horizontal scrolling for overflowing text. */
  enableAutoScroll: boolean;
  /** Callback for when a book is selected/clicked */
  onBookClick?: (book: BookWithState, event: React.MouseEvent | React.KeyboardEvent) => void;
  /** Callback for when the book's selection mark is clicked */
  onMarkClick?: (book: BookWithState, event: React.MouseEvent) => void;
  /** Styling for the container */
  style?: React.CSSProperties;
  /** Whether the card shows the keyboard focus (the ring and its tooltip). */
  isFocused?: boolean;
  /** Called on a pointer press anywhere on the card. */
  onPointerDown?: (e: React.PointerEvent) => void;
  /** The grid cell's role, column index and id, set on the card's root. */
  cellAttributes?: { role: "gridcell"; "aria-colindex": number; id: string };
}

/** What a card's tooltip shows: every tag by name with the pointed one framed (its index), or the title. */
type TooltipContent = number | "title" | "titleAndTags";

/** How much of the book has been read, 0–1: of a novel's text, or of a comic's pages. */
const readShare = ({ progress, lastReadPageIndex, totalPages }: BookWithState): number => {
  if (progress !== null) {
    return progress;
  }
  return totalPages === 0 ? 0 : Math.min(1, ((lastReadPageIndex ?? -1) + 1) / totalPages);
};

/**
 * A component to display a single book card.
 * A right-click asks the grid's menu host for the context menu.
 */
export default function BookCard({
  book,
  tags,
  size,
  enableAutoScroll,
  onBookClick,
  onMarkClick,
  style,
  isFocused = false,
  onPointerDown,
  cellAttributes,
}: BookCardProps) {
  const { t } = useTranslation();
  // A boolean, so only the cards gaining or losing the reading book render.
  const isReading = useAppSelector((state) => state.reader.book?.id === book.id);
  const { openBookMenu } = useBookshelfActions();
  const bookTags = useMemo(() => {
    if (!book?.tagIds || !tags) {
      return [];
    }
    return tags.filter((tag) => book.tagIds.includes(tag.id));
  }, [book?.tagIds, tags]);

  const isSelected = useAppSelector((state) => selectIsBookSelected(state, book.id));
  const tooltip = useRowTooltip(isFocused);
  const { part, isPointerIn, onMouseOver, onMouseLeave } = usePointedPart("data-tag-index");
  const [tagRow, setTagRow] = useState<HTMLElement | null>(null);

  let currentContent: TooltipContent = "title";
  if (bookTags.length > 0) {
    // The focused card's tooltip stays open when the pointer leaves, and goes back to the title.
    if (part !== null && (isPointerIn || !isFocused)) {
      currentContent = Number(part);
    } else if (isFocused && tooltip.slotProps) {
      // Anchored to the card, so opened by the keyboard and not by the pointer.
      currentContent = "titleAndTags";
    }
  }
  // A closing tooltip keeps what it was shown with.
  const [content, setContent] = useState(currentContent);
  if (tooltip.open && content !== currentContent) {
    setContent(currentContent);
  }

  // One tooltip for both: a second one around the dots would open together with the title's.
  let tooltipProps: Pick<TooltipProps, "title" | "placement" | "slotProps">;
  if (typeof content === "number") {
    const dots = dotCount(bookTags.length, size);
    tooltipProps = {
      title: (
        <TagNames
          tags={bookTags}
          isFramed={(index) => (content === dots ? index >= dots : index === content)}
        />
      ),
      placement: "top-start",
      slotProps: {
        popper: { anchorEl: tagRow },
        tooltip: {
          sx: {
            bgcolor: "background.paper",
            boxShadow: 4,
            padding: 1,
            // Wider for many tags, so that they fit the window's height.
            maxWidth: bookTags.length > 12 ? 480 : 240,
            // Over MUI's margin for each side, as the tooltip flips below the row.
            margin: "6px 0 !important",
          },
        },
      },
    };
  } else {
    const hidden = bookTags.length - KEYBOARD_TAG_NAMES;
    tooltipProps = {
      title:
        content === "titleAndTags" ? (
          <Stack sx={{ gap: 0.5 }}>
            <span>{book.displayName}</span>
            <TagNames tags={bookTags.slice(0, KEYBOARD_TAG_NAMES)} />
            {hidden > 0 && <span>{t("bookshelf.card.more-tags", { count: hidden })}</span>}
          </Stack>
        ) : (
          book.displayName
        ),
      placement: "right-start",
    };
  }
  const tagsId = cellAttributes && bookTags.length > 0 ? `${cellAttributes.id}-tags` : undefined;

  return (
    <Box
      sx={{
        padding: "8px",
        ...style,
      }}
      onContextMenu={(e) => openBookMenu(book, e)}
      onPointerDown={onPointerDown}
      {...(cellAttributes && {
        ...cellAttributes,
        "aria-selected": isSelected,
        "aria-label": book.displayName,
        "aria-describedby": tagsId,
      })}
    >
      <Tooltip {...tooltip} {...tooltipProps}>
        <Card
          onMouseOver={onMouseOver}
          onMouseLeave={onMouseLeave}
          sx={(theme) => {
            const inner = isSelected
              ? theme.palette.primary.main
              : isReading
                ? theme.palette.secondary.main
                : null;
            return {
              width: "100%",
              height: "100%",
              bgcolor: isReading ? alpha(theme.palette.secondary.main, 0.3) : "background.paper",
              position: "relative",
              transition: "none",
              ...(isFocused
                ? {
                    outline: "none",
                    boxShadow: focusRingShadow(theme, inner, isReading ? theme.shadows[8] : null),
                  }
                : {
                    outline: inner ? `3px solid ${inner}` : "none",
                    boxShadow: isReading ? 8 : 1,
                  }),
            };
          }}
        >
          {isReading && (
            <Chip
              icon={<MenuBook fontSize="small" />}
              label={t("bookshelf.reading-chip-label")}
              color="secondary"
              size="small"
              sx={{
                position: "absolute",
                top: 4,
                right: 4,
                zIndex: 1,
              }}
            />
          )}
          <SelectionMark bookId={book.id} onClick={(e) => onMarkClick?.(book, e)} />
          <CardClickArea
            onClick={(e) => onBookClick?.(book, e)}
            sx={{ width: "100%", height: "100%", display: "flex", flexDirection: "column" }}
          >
            <CardContent
              sx={{
                width: "100%",
                padding: 1,
                display: "flex",
                flexDirection: "column",
                flexGrow: 1,
              }}
            >
              <Box sx={{ position: "relative", flexGrow: 1, width: "100%", height: "100%" }}>
                <CoverImage
                  thumbnailPath={book.thumbnailPath}
                  alt={book.displayName}
                  sx={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: "100%",
                    objectPosition: "center center",
                    objectFit: "contain",
                    opacity: isSelected ? 0.8 : 1,
                  }}
                />
              </Box>

              <AutoScrollTypography
                variant="body1"
                text={book.displayName}
                enabled={enableAutoScroll}
                sx={{ paddingTop: "6px", paddingBottom: "4px" }}
              />
              <TagDots
                id={tagsId}
                tags={bookTags}
                size={size}
                pointed={typeof content === "number" && tooltip.open ? content : null}
                rowRef={setTagRow}
              />
              <LinearProgress
                variant="determinate"
                value={readShare(book) * 100}
                sx={{
                  height: 8,
                  borderRadius: 1,
                }}
              />
            </CardContent>
          </CardClickArea>
        </Card>
      </Tooltip>
    </Box>
  );
}
