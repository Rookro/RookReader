import Fullscreen from "@mui/icons-material/Fullscreen";
import FullscreenExit from "@mui/icons-material/FullscreenExit";
import { IconButton } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppSelector } from "../../../store/store";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { useToggleFullscreen } from "../hooks/useToggleFullscreen";

/** The toolbar button that turns full screen on or off. */
export default function FullscreenButton() {
  const { t } = useTranslation();
  const isFullscreen = useAppSelector((state) => state.view.isFullscreen);
  const toggleFullscreen = useToggleFullscreen();
  const hint = useShortcutHint({ scope: "global", command: "toggleFullscreen" });
  const label = t(isFullscreen ? "common.exit-fullscreen" : "common.fullscreen");

  return (
    <Tooltip title={hint.tooltip(label)}>
      <IconButton
        onClick={toggleFullscreen}
        aria-label={label}
        aria-keyshortcuts={hint.aria}
        data-testid="toggle-fullscreen"
      >
        {isFullscreen ? <FullscreenExit /> : <Fullscreen />}
      </IconButton>
    </Tooltip>
  );
}
