import type { JSX } from "react";

/** One side-pane tab: its icon button and the panel it shows. */
export interface SideTab {
  /**
   * The number the settings save (`layout.sidePane.tabIndex`) while the tab is selected. It stays
   * the tab's own whichever other tabs are shown, so never change it or give it to another tab.
   */
  id: number;
  /** The accessible name and tooltip of the tab. */
  label: string;
  /** The icon shown in the tab strip. */
  icon: JSX.Element;
  /** The panel shown while the tab is selected. */
  panel: JSX.Element;
}
