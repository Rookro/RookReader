import { Badge, Box, Card, CardActionArea, CardContent, Tooltip } from "@mui/material";
import { useMemo } from "react";
import AutoScrollTypography from "../../../components/ui/AutoScrollTypography/AutoScrollTypography";
import { useContextMenuAnchor } from "../../../components/ui/ContextMenu/useContextMenuAnchor";
import type { BookWithState, Series } from "../../../domain/entities";
import CoverImage from "./CoverImage";
import SeriesContextMenu from "./SeriesContextMenu";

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
  /** Whether the card is currently focused via keyboard navigation */
  isFocused?: boolean;
}

/**
 * A component to display a series of books as a single card with a stack effect.
 * Handles its own context menu internally.
 */
export default function SeriesCard({
  series,
  books,
  enableAutoScroll = true,
  onClick,
  style,
  isFocused,
}: SeriesCardProps) {
  const { anchor: menuAnchor, open: handleContextMenu, close: closeMenu } = useContextMenuAnchor();

  // Sort books by seriesOrder to ensure the first volume is on top if possible
  const sortedBooks = useMemo(() => {
    return [...books].sort((a, b) => (a.seriesOrder ?? 0) - (b.seriesOrder ?? 0));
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
      onContextMenu={handleContextMenu}
    >
      <Tooltip title={series.name} followCursor placement="right-start">
        <Card
          sx={{
            width: "100%",
            height: "100%",
            outline: isFocused ? "3px solid" : "none",
            outlineColor: "action.focus",
            boxShadow: isFocused ? 8 : 1,
          }}
        >
          <CardActionArea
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
          </CardActionArea>
        </Card>
      </Tooltip>
      <SeriesContextMenu series={series} anchor={menuAnchor} onClose={closeMenu} />
    </Box>
  );
}
