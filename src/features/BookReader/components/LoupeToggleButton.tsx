import ZoomIn from "@mui/icons-material/ZoomIn";
import { IconButton } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { loupeToggled } from "../slice";

/**
 * The toolbar button that switches the loupe on and off. The lens appears once the pointer is
 * over the pages.
 */
export default function LoupeToggleButton() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const hasPages = useAppSelector((state) => state.reader.entries.length > 0);
  const isLoupeEnabled = useAppSelector((state) => state.reader.isLoupeEnabled);
  const hint = useShortcutHint({ scope: "reader", command: "toggleLoupe" });

  const isDisabled = isNovel || !hasPages;
  const label = t("book-reader.toggle-loupe");

  return (
    <Tooltip title={isNovel ? label : hint.tooltip(label)} describeChild>
      <span>
        <IconButton
          onClick={() => dispatch(loupeToggled())}
          disabled={isDisabled}
          color={isLoupeEnabled ? "primary" : "default"}
          aria-label={label}
          aria-pressed={isLoupeEnabled}
          aria-keyshortcuts={isDisabled ? undefined : hint.aria}
          data-testid="reader-toggle-loupe"
        >
          <ZoomIn />
        </IconButton>
      </span>
    </Tooltip>
  );
}
