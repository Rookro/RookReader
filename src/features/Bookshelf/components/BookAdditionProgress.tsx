import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppSelector } from "../../../store/store";
import { selectBookAdditionProgress } from "../additionSlice";

/** How long adding books takes before its progress is shown, so a short one does not flash. */
const SHOW_DELAY_MS = 500;

/** Shows how many books are done while books are added; takes no room otherwise. */
export default function BookAdditionProgress() {
  const { t } = useTranslation();
  const labelId = useId();
  const progress = useAppSelector(selectBookAdditionProgress);
  const isAdding = progress !== null;
  const [isDelayOver, setIsDelayOver] = useState(false);

  useEffect(() => {
    if (!isAdding) {
      return;
    }
    const timer = setTimeout(() => setIsDelayOver(true), SHOW_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setIsDelayOver(false);
    };
  }, [isAdding]);

  const shown = isDelayOver ? progress : null;
  const count = shown && `${shown.done} / ${shown.total}`;

  return (
    <Box
      sx={[
        { flexShrink: 0 },
        shown !== null && { borderTop: 1, borderColor: "divider", paddingX: 2, paddingY: 1 },
      ]}
    >
      <Stack direction="row" sx={{ gap: 1, justifyContent: "space-between" }}>
        {/* Always there, so that a screen reader announces the label when it appears; the count,
            outside of it, would be read again for every book. */}
        <Typography
          id={labelId}
          role="status"
          variant="body2"
          color="textSecondary"
          noWrap
          sx={{ minWidth: 0 }}
        >
          {shown && t("bookshelf.book-addition.progress")}
        </Typography>
        {shown && (
          <Typography
            aria-hidden
            variant="body2"
            color="textSecondary"
            sx={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}
          >
            {count}
          </Typography>
        )}
      </Stack>
      {shown && (
        <LinearProgress
          variant="determinate"
          value={Math.round((shown.done / shown.total) * 100)}
          aria-labelledby={labelId}
          aria-valuetext={count ?? undefined}
          sx={{ marginTop: 0.5, marginBottom: 0.5, borderRadius: 1 }}
        />
      )}
    </Box>
  );
}
