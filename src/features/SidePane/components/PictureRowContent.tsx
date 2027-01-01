import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

/** Props for {@link PictureRowContent}. */
export interface PictureRowContentProps {
  /** The picture; it fills a box of {@link pictureSize}. */
  picture: ReactNode;
  /** The size of the picture's box in px; that of a cover, 34 × 48, by default. */
  pictureSize?: { width: number; height: number };
  /** The title, shown in up to two lines. */
  title: string;
  /** The text below the title at the left, which gives way to the one at the right. */
  captionStart: string;
  /** The text below the title at the right. */
  captionEnd: string;
  /** The share the bar shows, 0–1; null shows no bar. */
  share: number | null;
}

/** The theme's 1.66 would let two lines of title and the bar fill the row to the last pixel. */
const CAPTION_LINE_HEIGHT = 1.4;

/** What a side pane row with a picture holds, inside its `ListItemButton`. */
export default function PictureRowContent({
  picture,
  pictureSize = { width: 34, height: 48 },
  title,
  captionStart,
  captionEnd,
  share,
}: PictureRowContentProps) {
  return (
    <>
      <Box sx={{ ...pictureSize, flexShrink: 0, marginRight: 1 }}>{picture}</Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography
          sx={{
            fontSize: 13,
            lineHeight: 1.3,
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: 2,
            overflow: "hidden",
            overflowWrap: "anywhere",
          }}
        >
          {title}
        </Typography>
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            gap: 1,
            color: "text.secondary",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <Typography
            variant="caption"
            noWrap
            sx={{ minWidth: 0, lineHeight: CAPTION_LINE_HEIGHT }}
          >
            {captionStart}
          </Typography>
          <Typography
            variant="caption"
            noWrap
            sx={{ flexShrink: 0, lineHeight: CAPTION_LINE_HEIGHT }}
          >
            {captionEnd}
          </Typography>
        </Stack>
        {share !== null && (
          <LinearProgress
            aria-hidden
            variant="determinate"
            value={share * 100}
            sx={{ height: 3, borderRadius: 1 }}
          />
        )}
      </Box>
    </>
  );
}
