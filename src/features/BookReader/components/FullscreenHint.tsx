import { Box } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useViewShown } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { selectBarsHidden } from "../../SidePane/selectors";
import { useEdgeBar } from "../EdgeBarsContext";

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
  const [isOver, setIsOver] = useState(false);
  const isShown = barsHidden && isReaderShown && !isOver;

  if (isShown && isToolbarShown) {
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
    <Box
      role="status"
      sx={(theme) => ({
        position: "absolute",
        // Where the toolbar would be: the update notice stands right below that.
        top: 8,
        left: "50%",
        transform: "translateX(-50%)",
        // Else `left` would leave it only half of the width.
        width: "max-content",
        maxWidth: "calc(100% - 16px)",
        // Above the loupe and the bars.
        zIndex: theme.zIndex.appBar + 2,
        pointerEvents: "none",
        padding: "4px 16px",
        borderRadius: 4,
        bgcolor: "rgba(20, 20, 20, 0.88)",
        color: "common.white",
        fontSize: "0.875rem",
        textAlign: "center",
      })}
    >
      {t("book-reader.fullscreen-hint.edges")}{" "}
      <Box component="span" sx={{ whiteSpace: "nowrap" }}>
        {t("book-reader.fullscreen-hint.exit", { keys: key ? `${key} / Esc` : "Esc" })}
      </Box>
    </Box>
  );
}
