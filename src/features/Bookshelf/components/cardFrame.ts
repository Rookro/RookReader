import { alpha, type Theme } from "@mui/material";
import { focusRingShadow } from "./focusRing";

/** What the frame of a grid card tells. */
export interface CardFrameState {
  /** Whether it is the card of the book being read, or of its series. */
  isReading: boolean;
  /** Whether the book is selected; a series never is. */
  isSelected: boolean;
  /** Whether the card shows the keyboard focus. */
  isFocused: boolean;
}

/**
 * The background, outline and shadow of a grid card, the same for a book and a series.
 *
 * @param theme - The theme.
 * @param state - What the frame tells.
 * @returns The styles for the card's `sx`.
 */
export const cardFrame = (theme: Theme, { isReading, isSelected, isFocused }: CardFrameState) => {
  const inner = isSelected
    ? theme.palette.primary.main
    : isReading
      ? theme.palette.secondary.main
      : null;
  return {
    width: "100%",
    height: "100%",
    bgcolor: isReading ? alpha(theme.palette.secondary.main, 0.3) : "background.paper",
    position: "relative" as const,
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
};
