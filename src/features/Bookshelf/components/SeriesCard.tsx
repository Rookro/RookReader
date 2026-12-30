import Search from "@mui/icons-material/Search";
import { Badge, Box, Card, CardContent, LinearProgress, Typography } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import AutoScrollTypography from "../../../components/ui/AutoScrollTypography/AutoScrollTypography";
import CoverImage from "../../../components/ui/CoverImage";
import Tooltip from "../../../components/ui/Tooltip";
import type { BookWithState, Series } from "../../../domain/entities";
import { useRowTooltip } from "../../../hooks/useRowTooltip";
import { useAppSelector } from "../../../store/store";
import { sortBySeriesOrder } from "../../../utils/BookSortUtils";
import { readShare } from "../../../utils/readingPosition";
import { useBookshelfActions } from "./BookshelfActionsContext";
import CardClickArea from "./CardClickArea";
import { cardFrame } from "./cardFrame";
import ReadingChip from "./ReadingChip";
import { type CardSize, cardLine } from "./TagDots";

export interface SeriesCardProps {
  /** The series to display */
  series: Series;
  /** The list of books in this series */
  books: BookWithState[];
  /** The books of the series that the search found it by, or null */
  matches: BookWithState[] | null;
  /** The size of the card */
  size: CardSize;
  /** Whether to enable automatic horizontal scrolling for overflowing text. */
  enableAutoScroll?: boolean;
  /** Callback for when the series is clicked */
  onClick: (seriesId: number) => void;
  /** Styling for the container */
  style?: React.CSSProperties;
  /** Whether the card shows the keyboard focus (the ring and its tooltip). */
  isFocused?: boolean;
  /** Called on a pointer press anywhere on the card. */
  onPointerDown?: (e: React.PointerEvent) => void;
  /** The grid cell's role, column index and id, set on the card's root. */
  cellAttributes?: { role: "gridcell"; "aria-colindex": number; id: string };
}

/**
 * A component to display a series of books as a single card with a stack effect.
 * A right-click asks the grid's menu host for the context menu.
 */
export default function SeriesCard({
  series,
  books,
  matches,
  size,
  enableAutoScroll = true,
  onClick,
  style,
  isFocused = false,
  onPointerDown,
  cellAttributes,
}: SeriesCardProps) {
  const { t } = useTranslation();
  const { openSeriesMenu } = useBookshelfActions();
  const tooltip = useRowTooltip(isFocused);
  // A boolean, so only the cards gaining or losing the reading book render.
  const isReading = useAppSelector((state) => books.some(({ id }) => id === state.reader.book?.id));
  const share = books.reduce((sum, book) => sum + readShare(book), 0) / books.length;

  // Sort books by seriesOrder to ensure the first volume is on top if possible
  const sortedBooks = useMemo(() => {
    return [...books].sort(sortBySeriesOrder);
  }, [books]);

  // Use the first few books for the stack effect
  const stackBooks = useMemo(() => sortedBooks.slice(0, 3), [sortedBooks]);

  const handleCardClick = () => {
    onClick(series.id);
  };

  const readingId = cellAttributes && isReading ? `${cellAttributes.id}-reading` : undefined;
  const matchesId = cellAttributes && matches ? `${cellAttributes.id}-matches` : undefined;

  return (
    <Box
      sx={{
        padding: "8px",
        ...style,
      }}
      onContextMenu={(e) => openSeriesMenu(series, e)}
      onPointerDown={onPointerDown}
      {...(cellAttributes && {
        ...cellAttributes,
        "aria-label": t("bookshelf.grid.series-label", { name: series.name, count: books.length }),
        "aria-describedby": [readingId, matchesId].filter(Boolean).join(" ") || undefined,
      })}
    >
      <Tooltip title={series.name} placement="right-start" {...tooltip}>
        <Card sx={(theme) => cardFrame(theme, { isReading, isSelected: false, isFocused })}>
          {isReading && <ReadingChip id={readingId} />}
          <CardClickArea
            onClick={handleCardClick}
            sx={{ height: "100%", display: "flex", flexDirection: "column" }}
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
                <Badge
                  badgeContent={books.length}
                  color="primary"
                  sx={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    zIndex: 10,
                    pointerEvents: "none",
                  }}
                />

                {/* Stack effect (max 3 books) */}
                {stackBooks.map((book, index) => {
                  // index 0: Top cover, index 2: Bottom-most
                  const offset = index * 5;

                  return (
                    <Box
                      key={book.id}
                      sx={{
                        position: "absolute",
                        top: `${3 + offset}%`,
                        left: `${3 + offset}%`,
                        width: "85%",
                        height: "85%",
                        zIndex: 3 - index,
                        boxShadow: 4,
                        transition: "transform 0.2s",
                        backgroundColor: "background.paper",
                        borderRadius: "2px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        "&:hover": {
                          transform: "translateY(-2%)",
                        },
                      }}
                    >
                      <CoverImage
                        thumbnailPath={book.thumbnailPath}
                        alt={book.displayName}
                        sx={{
                          width: "100%",
                          height: "100%",
                          objectPosition: "center center",
                          objectFit: "contain",
                          borderRadius: "2px",
                        }}
                      />
                    </Box>
                  );
                })}
              </Box>
              <AutoScrollTypography
                variant="body1"
                text={series.name}
                enabled={enableAutoScroll}
                sx={{ paddingTop: "6px", paddingBottom: "4px" }}
              />
              <Box
                id={matchesId}
                sx={{
                  ...cardLine(size),
                  display: "flex",
                  alignItems: "center",
                  gap: "3px",
                }}
              >
                {matches && (
                  <>
                    <Search color="primary" sx={{ fontSize: 12 }} />
                    <Typography
                      noWrap
                      sx={{ fontSize: 11, lineHeight: 1, color: "text.secondary" }}
                    >
                      {t("bookshelf.card.matches", { count: matches.length })}
                    </Typography>
                  </>
                )}
              </Box>
              <LinearProgress
                variant="determinate"
                value={share * 100}
                sx={{ height: 8, borderRadius: 1 }}
              />
            </CardContent>
          </CardClickArea>
        </Card>
      </Tooltip>
    </Box>
  );
}
