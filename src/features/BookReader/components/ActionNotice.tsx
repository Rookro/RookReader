import Bookmark from "@mui/icons-material/Bookmark";
import BookmarkBorder from "@mui/icons-material/BookmarkBorder";
import { Box, Stack } from "@mui/material";
import { type ReactElement, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import ReadingDirectionIcon from "../../../components/ui/ReadingDirectionIcon";
import SpreadIcon from "../../../components/ui/SpreadIcon";
import SpreadShiftIcon from "../../../components/ui/SpreadShiftIcon";
import { useViewShown } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import { selectBarsHidden } from "../../SidePane/selectors";
import { useEdgeBar } from "../EdgeBarsContext";
import type { ActionNoticeKind } from "../types/ActionNotice";
import ScreenPill from "./ScreenPill";

/** How long a notice stays. */
const SHOWN_MS = 1200;

const ICON_SX = { fontSize: 18 };

/** The icon the toolbar shows for the same state. */
const ICONS: Record<ActionNoticeKind, ReactElement> = {
  "bookmark-added": <Bookmark sx={ICON_SX} />,
  "bookmark-removed": <BookmarkBorder sx={ICON_SX} />,
  spread: <SpreadIcon isSpread sx={ICON_SX} />,
  "single-page": <SpreadIcon isSpread={false} sx={ICON_SX} />,
  "spread-shifted": <SpreadShiftIcon isShifted sx={ICON_SX} />,
  "spread-reset": <SpreadShiftIcon isShifted={false} sx={ICON_SX} />,
  "direction-rtl": <ReadingDirectionIcon direction="rtl" sx={ICON_SX} />,
  "direction-ltr": <ReadingDirectionIcon direction="ltr" sx={ICON_SX} />,
};

/**
 * Tells for a moment what a command changed, while full screen hides the toolbar that would show
 * it.
 */
export default function ActionNotice() {
  const { t } = useTranslation();
  const notice = useAppSelector((state) => state.reader.actionNotice);
  const isReaderShown = useViewShown();
  const barsHidden = useAppSelector(selectBarsHidden);
  const { isShown: isToolbarShown } = useEdgeBar("top");
  // The notice itself, so that a late timer ends no other one.
  const [over, setOver] = useState<typeof notice>(null);
  const canShow = barsHidden && isReaderShown && !isToolbarShown;
  const shown = canShow && notice !== over ? notice : null;

  // One that cannot be shown now would come too late.
  if (!canShow && notice !== over) {
    setOver(notice);
  }
  useEffect(() => {
    if (!shown) {
      return;
    }
    const timer = setTimeout(() => setOver(shown), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    // Always there: screen readers may miss a text that comes together with its region.
    <Box role="status" sx={{ position: "absolute", top: 0, left: 0, right: 0 }}>
      {shown && (
        <ScreenPill>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            {ICONS[shown.kind]}
            {t(`book-reader.action-notice.${shown.kind}`)}
          </Stack>
        </ScreenPill>
      )}
    </Box>
  );
}
