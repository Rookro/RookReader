import { Badge, Box, Card, CardContent } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import AutoScrollTypography from "../../../components/ui/AutoScrollTypography/AutoScrollTypography";
import CoverImage from "../../../components/ui/CoverImage";
import Tooltip from "../../../components/ui/Tooltip";
import type { BookWithState, Series } from "../../../domain/entities";
import { useRowTooltip } from "../../../hooks/useRowTooltip";
import { sortBySeriesOrder } from "../../../utils/BookSortUtils";
import { useBookshelfActions } from "./BookshelfActionsContext";
import CardClickArea from "./CardClickArea";
import { focusRingShadow } from "./focusRing";

export interface SeriesCardProps {
  /** The series to display */
  series: Series;
  /** The list of books in this series */
  books: BookWithState[];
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

  // Sort books by seriesOrder to ensure the first volume is on top if possible
  const sortedBooks = useMemo(() => {
    return [...books].sort(sortBySeriesOrder);
  }, [books]);

  // Use the first few books for the stack effect
  const stackBooks = useMemo(() => sortedBooks.slice(0, 3), [sortedBooks]);

  const handleCardClick = () => {
    onClick(series.id);
  };

  return (
    <Box
      key={series.id}
      sx={{
        padding: "8px",
        ...style,
      }}
      onContextMenu={(e) => openSeriesMenu(series, e)}
      onPointerDown={onPointerDown}
      {...(cellAttributes && {
        ...cellAttributes,
        "aria-label": t("bookshelf.grid.series-label", { name: series.name, count: books.length }),
      })}
    >
      <Tooltip title={series.name} placement="right-start" {...tooltip}>
        <Card
          sx={(theme) => ({
            width: "100%",
            height: "100%",
            transition: "none",
            boxShadow: isFocused ? focusRingShadow(theme, null, null) : 1,
          })}
        >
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
                sx={{ paddingTop: 1, paddingBottom: 1 }}
              />
            </CardContent>
          </CardClickArea>
        </Card>
      </Tooltip>
    </Box>
  );
}
