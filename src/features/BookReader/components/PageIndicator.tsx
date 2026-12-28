import { Box, Typography } from "@mui/material";
import { useAppSelector } from "../../../store/store";
import { lastShownPageIndex } from "../slice";

const SAME_CELL = { gridArea: "1 / 1" } as const;

/**
 * The dash of a range of pages, drawn at half the height of the digits. The character itself is
 * made for small letters and stands lower, in each font at another height.
 */
const Dash = () => (
  <Box
    component="span"
    sx={{
      display: "inline-block",
      // Its lower edge, not its text, then stands on the line that `verticalAlign` moves from.
      overflow: "hidden",
      width: "0.28em",
      height: "max(1px, 0.08em)",
      verticalAlign: "0.32em",
      bgcolor: "currentColor",
    }}
  >
    {/* For screen readers. */}
    <span style={{ fontSize: 0 }}>-</span>
  </Box>
);

/** The text `2 - 3 / 10`, or `4 / 10` without a second page. */
const Pages = ({ first, last, count }: { first: string; last?: string; count: number }) => (
  <>
    {first}
    {last !== undefined && (
      <>
        {" "}
        <Dash /> {last}
      </>
    )}
    {` / ${count}`}
  </>
);

/**
 * Tells which pages are on screen, such as `4 / 10`, or `2 - 3 / 10` for a spread.
 *
 * Its width is that of the longest text the open book can have, so that the slider beside it
 * keeps its length. Kept apart from the slider, which does not follow the spread flag.
 */
export default function PageIndicator() {
  const count = useAppSelector((state) => state.reader.entries.length);
  const first = useAppSelector((state) => state.reader.index);
  const last = useAppSelector((state) => lastShownPageIndex(state.reader));

  const anyPage = "0".repeat(String(count).length);

  return (
    <Box
      sx={{
        display: "grid",
        flexShrink: 0,
        justifyItems: "end",
        whiteSpace: "nowrap",
        // Digits of one width, as the reserved text stands for any page.
        fontVariantNumeric: "tabular-nums",
        // About half a space: whole ones pull the numbers apart.
        wordSpacing: "-0.14em",
      }}
    >
      <Typography aria-hidden sx={{ ...SAME_CELL, visibility: "hidden" }}>
        <Pages first={anyPage} last={anyPage} count={count} />
      </Typography>
      <Typography sx={SAME_CELL} data-testid="page-indicator">
        <Pages
          first={String(count === 0 ? 0 : first + 1)}
          last={last > first ? String(last + 1) : undefined}
          count={count}
        />
      </Typography>
    </Box>
  );
}
