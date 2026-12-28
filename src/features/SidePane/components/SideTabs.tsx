import { Tab, Tabs } from "@mui/material";
import type React from "react";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppSelector } from "../../../store/store";
import { releaseMouseFocus } from "../../../utils/releaseMouseFocus";
import { useApplySidePane } from "../hooks/useApplySidePane";
import { useSidePaneFocus } from "../SidePaneFocusContext";
import { isInSidePane, SIDE_PANE_ATTRIBUTE } from "../sidePaneDom";
import type { SideTab } from "../types";

/**
 * Side tabs component. `index` is the selected tab's position in `tabs`.
 */
export default function SideTabs(props: { tabs: SideTab[]; index: number; isHidden: boolean }) {
  const { t } = useTranslation();
  const applySidePane = useApplySidePane();
  const savedTab = useAppSelector((state) => state.settings.layout.sidePane.tabIndex);
  const { returnToReader } = useSidePaneFocus();

  const handleTabClick = useCallback(
    (event: React.MouseEvent, index: number) => {
      releaseMouseFocus(event);
      if (props.index === index) {
        // Closing the pane chooses no tab: a tab that only stands in does not replace the saved one.
        applySidePane({
          isHidden: !props.isHidden,
          tabIndex: props.isHidden ? props.tabs[index].id : savedTab,
        });
        if (!props.isHidden && isInSidePane(document.activeElement)) {
          returnToReader();
        }
      }
    },
    [applySidePane, returnToReader, savedTab, props.tabs, props.index, props.isHidden],
  );

  const handleChange = useCallback(
    (_event: React.SyntheticEvent, newValue: number) => {
      applySidePane({ isHidden: false, tabIndex: props.tabs[newValue].id });
    },
    [applySidePane, props.tabs],
  );

  return (
    <Tabs
      {...{ [SIDE_PANE_ATTRIBUTE]: "" }}
      orientation="vertical"
      value={props.index}
      onChange={handleChange}
      aria-label={t("book-reader.side-panel-label")}
      sx={{
        borderColor: "divider",
        minWidth: "40px",
        width: "40px",
        "& .MuiTab-root": {
          minWidth: "40px",
        },
      }}
    >
      {props.tabs.map((tab, index) => (
        <Tooltip key={tab.id} title={tab.label} placement="right">
          <Tab icon={tab.icon} aria-label={tab.label} onClick={(e) => handleTabClick(e, index)} />
        </Tooltip>
      ))}
    </Tabs>
  );
}
