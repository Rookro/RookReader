import { useCallback } from "react";
import { useAppDispatch, useAppStore } from "../../../store/store";
import type { AppSettings } from "../../../types/AppSettings";
import { overlayPanelSet } from "../../MainView/slice";
import { setSidePane, updateSettings } from "../../Settings/slice";
import { selectBarsHidden } from "../selectors";

/**
 * Shows, hides or switches the side pane and saves it to the settings. While full screen hides
 * the bars, the panel over the page opens or closes instead, and only another tab is saved.
 *
 * @returns A function that applies a side-pane state.
 */
export const useApplySidePane = (): ((sidePane: AppSettings["layout"]["sidePane"]) => void) => {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  return useCallback(
    (requested: AppSettings["layout"]["sidePane"]) => {
      let sidePane = requested;
      const state = store.getState();
      if (selectBarsHidden(state)) {
        const saved = state.settings.layout.sidePane;
        dispatch(overlayPanelSet(!requested.isHidden));
        if (requested.tabIndex === saved.tabIndex) {
          return;
        }
        sidePane = { isHidden: saved.isHidden, tabIndex: requested.tabIndex };
      }
      // Optimistic: the pane moves on this input, not after the IPC round-trip.
      dispatch(setSidePane(sidePane));
      dispatch(updateSettings({ key: "layout", value: { sidePane } }));
    },
    [dispatch, store],
  );
};
