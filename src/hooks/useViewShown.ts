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

/**
 * Whether tooltips in this subtree may stay open (e.g. `false` while a collapsible container such
 * as the side pane is hidden, without marking the whole view hidden for layout hooks like
 * `useElementSize`). Outside a collapsible container it is `true`.
 */
export const TooltipShownContext = createContext(true);

/**
 * Reads whether tooltips in this subtree may show: both the view and any enclosing collapsible
 * container (such as the side pane) must be shown.
 *
 * @returns `true` while tooltips may show.
 */
export function useTooltipShown(): boolean {
  const viewShown = useViewShown();
  const tooltipShown = useContext(TooltipShownContext);
  return viewShown && tooltipShown;
}
