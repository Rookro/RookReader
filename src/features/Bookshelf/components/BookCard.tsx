import CheckCircle from "@mui/icons-material/CheckCircle";
import MenuBook from "@mui/icons-material/MenuBook";
import { alpha, Box, Card, CardContent, Chip, LinearProgress, Stack } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import AutoScrollTypography from "../../../components/ui/AutoScrollTypography/AutoScrollTypography";
import Tooltip from "../../../components/ui/Tooltip";
import type { BookWithState, Tag } from "../../../domain/entities";
import { useRowTooltip } from "../../../hooks/useRowTooltip";
import { useAppSelector } from "../../../store/store";
import { getReadableTextColor } from "../../../utils/ColorUtils";
import { selectIsBookSelected } from "../selectors";
import { useBookshelfActions } from "./BookshelfActionsContext";
import CardClickArea from "./CardClickArea";
import CoverImage from "./CoverImage";
import { focusRingShadow } from "./focusRing";

export interface BookCardProps {
  /** The book to display */
  book: BookWithState;
  /** The list of tags to display */
  tags: Tag[];
  /** The size of the card */
  size: "small" | "medium";
  /** Whether to enable automatic horizontal scrolling for overflowing text. */
  enableAutoScroll: boolean;
  /** Callback for when a book is selected/clicked */
  onBookClick?: (book: BookWithState, event: React.MouseEvent | React.KeyboardEvent) => void;
  /** Styling for the container */
  style?: React.CSSProperties;
  /** Whether the card shows the keyboard focus (the ring and its tooltip). */
  isFocused?: boolean;
  /** Called on a pointer press anywhere on the card. */
  onPointerDown?: (e: React.PointerEvent) => void;
  /** The grid cell's role, column index and id, set on the card's root. */
  cellAttributes?: { role: "gridcell"; "aria-colindex": number; id: string };
}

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

  return (
    <Box
      key={book.id}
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
      })}
    >
      <Tooltip title={book.displayName} placement="right-start" {...tooltip}>
        <Card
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
          {isSelected && (
            <CheckCircle
              color="primary"
              sx={{
                position: "absolute",
                top: 4,
                // Left, so it never sits under the "Reading" chip in the right corner.
                left: 4,
                zIndex: 2,
                backgroundColor: "background.paper",
                borderRadius: "50%",
              }}
            />
          )}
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
                {bookTags.length > 0 && (
                  <Stack
                    direction="row"
                    sx={{
                      position: "absolute",
                      top: 8,
                      left: 1,
                      flexWrap: "wrap",
                      justifyContent: "flex-start",
                      maxWidth: "100%",
                    }}
                  >
                    {bookTags.map((tag) => (
                      <Chip
                        key={tag.id}
                        label={tag.name}
                        size={size}
                        sx={(theme) => ({
                          backgroundColor: tag.colorCode,
                          color: getReadableTextColor(theme, tag.colorCode),
                          fontSize: "0.65rem",
                          height: "20px",
                        })}
                      />
                    ))}
                  </Stack>
                )}
              </Box>

              <AutoScrollTypography
                variant="body1"
                text={book.displayName}
                enabled={enableAutoScroll}
                sx={{ paddingTop: 1, paddingBottom: 1 }}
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
