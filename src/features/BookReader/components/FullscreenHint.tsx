import { Box } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useViewShown } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { selectBarsHidden } from "../../SidePane/selectors";
import { useEdgeBar } from "../EdgeBarsContext";
import ScreenPill from "./ScreenPill";

/** How long the hint stays. */
const SHOWN_MS = 2500;

/**
 * Tells at each start of full screen how to get the bars and how to leave, once the reader is on
 * the screen without them.
 */
export default function FullscreenHint() {
  const isFullscreen = useAppSelector((state) => state.view.isFullscreen);
  // Mounted anew for each start.
  return isFullscreen ? <HintOnce /> : null;
}

function HintOnce() {
  const { t } = useTranslation();
  const { key } = useShortcutHint({ scope: "global", command: "toggleFullscreen" });
  const isReaderShown = useViewShown();
  const barsHidden = useAppSelector(selectBarsHidden);
  const { isShown: isToolbarShown } = useEdgeBar("top");
  // The next message would stand in the same place.
  const notice = useAppSelector((state) => state.reader.actionNotice);
  const [noticeAtStart] = useState(notice);
  const hasNewNotice = notice !== null && notice !== noticeAtStart;
  const [isOver, setIsOver] = useState(false);
  const isShown = barsHidden && isReaderShown && !isOver;

  if (isShown && (isToolbarShown || hasNewNotice)) {
    setIsOver(true);
  }
  useEffect(() => {
    if (!isShown) {
      return;
    }
    const timer = setTimeout(() => setIsOver(true), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isShown]);

  if (!isShown) {
    return null;
  }
  return (
    <ScreenPill role="status">
      {t("book-reader.fullscreen-hint.edges")}{" "}
      <Box component="span" sx={{ whiteSpace: "nowrap" }}>
        {t("book-reader.fullscreen-hint.exit", { keys: key ? `${key} / Esc` : "Esc" })}
      </Box>
    </ScreenPill>
  );
}
