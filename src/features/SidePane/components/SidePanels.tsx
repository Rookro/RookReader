import { Box } from "@mui/material";
import TabPanel from "../../../components/ui/TabPanel/TabPanel";
import { TooltipShownContext } from "../../../hooks/useViewShown";
import { SIDE_PANE_ATTRIBUTE } from "../sidePaneDom";
import type { SideTab } from "../types";

/**
 * Side panels component. `index` is the selected tab's position in `tabs`.
 */
export default function SidePanels(props: { tabs: SideTab[]; index: number; isHidden: boolean }) {
  return (
    <Box
      {...{ [SIDE_PANE_ATTRIBUTE]: "" }}
      inert={props.isHidden}
      sx={{
        width: "100%",
        height: "100%",
        padding: "2px",
        bgcolor: (theme) => theme.palette.background.default,
      }}
    >
      <TooltipShownContext value={!props.isHidden}>
        {props.tabs.map((tab, index) => (
          <TabPanel
            value={props.index}
            index={index}
            key={tab.id}
            sx={{ width: "100%", height: "100%" }}
          >
            {tab.panel}
          </TabPanel>
        ))}
      </TooltipShownContext>
    </Box>
  );
}
