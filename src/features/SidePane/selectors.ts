import type { RootState } from "../../store/store";
import { selectIsWithoutBook } from "../BookReader/slice";

/**
 * Whether full screen hides the reader's bars, so that they come back only at the edges. They
 * stay while there is no page to make room for: no book is open, or it failed to open.
 *
 * @param state - The store's state.
 * @returns `true` while the toolbar, the side tabs, the side pane and the slider are hidden.
 */
export const selectBarsHidden = (state: RootState): boolean =>
  state.view.isFullscreen && !state.reader.loadFailed && !selectIsWithoutBook(state);

/**
 * Whether the side pane's panel is hidden: over the page while the bars are hidden, otherwise as
 * saved. Code that shows or uses the pane reads this instead of the setting; `useApplySidePane`
 * changes it.
 *
 * @param state - The store's state.
 * @returns `true` while no panel is shown.
 */
export const selectIsSidePaneHidden = (state: RootState): boolean =>
  selectBarsHidden(state)
    ? !state.view.isOverlayPanelOpen
    : state.settings.layout.sidePane.isHidden;
