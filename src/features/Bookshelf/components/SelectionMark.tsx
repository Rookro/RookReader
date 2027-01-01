import Check from "@mui/icons-material/Check";
import { Box } from "@mui/material";
import { useAppSelector } from "../../../store/store";
import { selectHasSelection, selectIsBookSelected } from "../selectors";

/** Props for {@link SelectionMark}. */
export interface SelectionMarkProps {
  /** The id of the card's book. */
  bookId: number;
  /** Called on a click. */
  onClick: (e: React.MouseEvent) => void;
}

/**
 * The checkbox in a book card's corner that selects the book: shown while the card is pointed at,
 * and on every card while something is selected.
 *
 * It reads the selection itself, so the first selected book does not render every card. It is only
 * drawn as a checkbox: the grid keeps the keyboard focus, and the cell tells whether the book is
 * selected.
 */
export default function SelectionMark({ bookId, onClick }: SelectionMarkProps) {
  const isSelected = useAppSelector((state) => selectIsBookSelected(state, bookId));
  const hasSelection = useAppSelector(selectHasSelection);

  return (
    <Box
      data-testid="selection-mark"
      onClick={onClick}
      sx={{
        position: "absolute",
        // Right, so it never sits under the "Reading" chip in the left corner.
        top: 0,
        right: 0,
        // Around the box, so it is easier to hit.
        padding: "6px",
        zIndex: 2,
        cursor: "pointer",
        opacity: hasSelection ? 1 : 0,
        ".MuiCard-root:hover &": { opacity: 1 },
      }}
    >
      <Box
        sx={{
          // Whole pixels, so its lines are sharp on a screen without scaling.
          width: 20,
          height: 20,
          boxSizing: "border-box",
          display: "grid",
          placeItems: "center",
          border: "2px solid",
          borderColor: isSelected ? "primary.main" : "text.secondary",
          borderRadius: "3px",
          backgroundColor: isSelected ? "primary.main" : "background.paper",
          color: "primary.contrastText",
        }}
      >
        {isSelected && <Check sx={{ fontSize: 16, stroke: "currentColor" }} />}
      </Box>
    </Box>
  );
}
