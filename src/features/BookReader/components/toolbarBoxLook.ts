import { alpha, type Theme } from "@mui/material";

/** A tint of the bar, in either theme. */
const tint = (opacity: number) => (theme: Theme) =>
  alpha(theme.palette.common[theme.palette.mode === "dark" ? "white" : "black"], opacity);

/**
 * How the text fields in the reader's bars look while they are not edited: what they show is not
 * what is edited, so they must not look like the path box of the File Navigator, but still like
 * something to click.
 */
export const TOOLBAR_BOX_LOOK = {
  bgcolor: tint(0.07),
  "&:hover": { bgcolor: tint(0.12) },
  "&&& .MuiOutlinedInput-notchedOutline": { borderColor: "transparent" },
} as const;
