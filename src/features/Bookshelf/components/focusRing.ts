import type { Theme } from "@mui/material";

/**
 * The N2 focus ring: a canvas-coloured gap and a text-coloured ring, drawn outside the card's own
 * selection or reading ring when it has one, as box-shadow layers so nothing shifts.
 *
 * @param theme - The theme.
 * @param inner - The card's own ring colour, or null.
 * @param elevation - A shadow to keep under the rings, or null.
 * @returns A `box-shadow` value.
 */
export const focusRingShadow = (
  theme: Theme,
  inner: string | null,
  elevation: string | null,
): string => {
  const gap = theme.palette.background.default;
  const ring = theme.palette.text.primary;
  const layers = inner
    ? [`0 0 0 3px ${inner}`, `0 0 0 5px ${gap}`, `0 0 0 8px ${ring}`]
    : [`0 0 0 2px ${gap}`, `0 0 0 5px ${ring}`];
  return [...layers, ...(elevation ? [elevation] : [])].join(", ");
};
