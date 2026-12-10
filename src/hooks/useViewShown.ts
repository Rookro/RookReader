import { createContext, useContext } from "react";

/**
 * Whether the view (the reader or the bookshelf) a component is mounted in is shown. Both views
 * stay mounted and the hidden one is only `display: none`, so `MainView` provides this to each.
 * Outside a view it is `true`.
 */
export const ViewShownContext = createContext(true);

/**
 * Reads whether the view this component is mounted in is shown.
 *
 * @returns `true` while the view is shown, and outside a view.
 */
export function useViewShown(): boolean {
  return useContext(ViewShownContext);
}
