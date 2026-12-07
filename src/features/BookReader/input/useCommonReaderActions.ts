import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { useApplySidePane } from "../../SidePane/hooks/useApplySidePane";
import { useSidePaneFocus } from "../../SidePane/SidePaneFocusContext";
import { useToggleBookmark } from "../hooks/useToggleBookmark";
import {
  goBackBookHistory,
  goForwardBookHistory,
  toggleReadingDirection,
  toggleSpreadShift,
} from "../slice";
import type { CommonAction } from "./bindings";

/**
 * The reader view's shortcut actions, each doing what its toolbar or side-tab button does.
 * Spread and direction act on comics only.
 *
 * @returns The action for each common binding.
 */
export const useCommonReaderActions = (): Record<CommonAction, () => void> => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const enableSpread = useAppSelector((state) => state.settings.reader.comic.enableSpread);
  const { isHidden, tabIndex } = useAppSelector((state) => state.settings.layout.sidePane);
  const toggleBookmark = useToggleBookmark();
  const applySidePane = useApplySidePane();
  const { enterPane, returnToReader, switchPanel } = useSidePaneFocus();

  return {
    toggleSpread: () => {
      if (!isNovel) {
        dispatch(
          updateSettings({ key: "reader", value: { comic: { enableSpread: !enableSpread } } }),
        );
      }
    },
    shiftSpread: () => {
      if (!isNovel && enableSpread) {
        dispatch(toggleSpreadShift());
      }
    },
    toggleDirection: () => {
      if (!isNovel) {
        dispatch(toggleReadingDirection());
      }
    },
    toggleBookmark,
    toggleSidePane: () => applySidePane({ isHidden: !isHidden, tabIndex }),
    historyBack: () => {
      dispatch(goBackBookHistory());
    },
    historyForward: () => {
      dispatch(goForwardBookHistory());
    },
    focusSidePane: enterPane,
    focusReader: returnToReader,
    nextSidePanel: () => switchPanel(1),
    previousSidePanel: () => switchPanel(-1),
    showBookshelf: () => {
      dispatch(setActiveView("bookshelf", true));
    },
    openSettings: () => {
      void openSettingsWindow(t("common.settings"), true);
    },
  };
};
