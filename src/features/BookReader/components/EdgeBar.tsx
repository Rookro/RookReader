import { Box, type SxProps, type Theme } from "@mui/material";
import type { ReactNode } from "react";
import { TooltipShownContext } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import { selectBarsHidden, selectIsSidePaneHidden } from "../../SidePane/selectors";
import { useEdgeBar } from "../EdgeBarsContext";

/** The width of the side tabs, which the panel opens beside. */
const TABS_WIDTH = 40;

/** The custom property on the reader's root with the panel's width in the window. */
export const SIDE_PANEL_WIDTH_VAR = "--side-panel-width";

/** Lays a bar over the page; `off` moves it off the screen. */
const overPage = (isShown: boolean, off: string): SxProps<Theme> => ({
  zIndex: (theme) => theme.zIndex.appBar + 1,
  bgcolor: "background.paper",
  boxShadow: isShown ? 4 : 0,
  transform: isShown ? "none" : off,
  transition: "transform 180ms ease-out",
  "@media (prefers-reduced-motion: reduce)": { transition: "none" },
});

/** Props for {@link EdgeBar} and {@link EdgePanel}. */
export interface EdgeBarProps {
  /** The bar. */
  children: ReactNode;
}

/**
 * A bar of the reader. In a window it is where it stands in the layout; while full screen hides
 * the bars it lies over the page at its edge, on or off the screen. It is always there and only
 * its styles change, so that nothing in it is mounted again.
 */
export function EdgeBar({
  edge,
  children,
}: EdgeBarProps & {
  /** The edge it stands at. */
  edge: "top" | "bottom" | "left";
}) {
  const barsHidden = useAppSelector(selectBarsHidden);
  const isPanelOpen = !useAppSelector(selectIsSidePaneHidden);
  const { isShown: isAtEdge, insets, ref } = useEdgeBar(edge);
  const isShown = !barsHidden || isAtEdge || (edge === "left" && isPanelOpen);

  const place = {
    top: { top: 0, left: 0, right: 0 },
    bottom: { bottom: 0, left: 0, right: 0 },
    left: { left: 0, top: insets.top, bottom: insets.bottom },
  }[edge];
  const off = { top: "translateY(-100%)", bottom: "translateY(100%)", left: "translateX(-100%)" };

  return (
    <Box
      ref={ref}
      data-testid={`edge-bar-${edge}`}
      sx={
        barsHidden ? { position: "absolute", ...place, ...overPage(isShown, off[edge]) } : undefined
      }
    >
      <TooltipShownContext value={isShown}>{children}</TooltipShownContext>
    </Box>
  );
}

/**
 * The side panel. In a window it fills its pane; while full screen hides the bars it lies over the
 * page beside the tabs, with the width it has in the window.
 *
 * The pane around it has no width then and cuts off what overflows, which `position: fixed` gets
 * past only as long as no element between it and the window has a `transform`, `filter` or
 * `contain`.
 */
export function EdgePanel({ children }: EdgeBarProps) {
  const barsHidden = useAppSelector(selectBarsHidden);
  const isOpen = !useAppSelector(selectIsSidePaneHidden);
  const { insets } = useEdgeBar("left");

  return (
    <Box
      data-testid="edge-bar-panel"
      sx={
        barsHidden
          ? {
              position: "fixed",
              top: insets.top,
              bottom: insets.bottom,
              left: TABS_WIDTH,
              width: `var(${SIDE_PANEL_WIDTH_VAR})`,
              maxWidth: `calc(100vw - ${TABS_WIDTH}px)`,
              ...overPage(isOpen, `translateX(calc(-100% - ${TABS_WIDTH}px))`),
              // It slides out from behind the tabs.
              zIndex: "appBar",
            }
          : { height: "100%" }
      }
    >
      {children}
    </Box>
  );
}
