import { useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { useToggleFullscreen } from "../../MainView/hooks/useToggleFullscreen";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { useApplySidePane } from "../../SidePane/hooks/useApplySidePane";
import { useSidePaneFocus } from "../../SidePane/SidePaneFocusContext";
import { selectIsSidePaneHidden } from "../../SidePane/selectors";
import { adjacentBookRequested } from "../adjacentBook/adjacentBookSlice";
import { useToggleBookmark } from "../hooks/useToggleBookmark";
import {
  goBackBookHistory,
  goForwardBookHistory,
  toggleReadingDirection,
  toggleSpreadShift,
} from "../slice";
import type { CommonActions } from "./dispatch";

/**
 * The reader view's shortcut actions, each doing what its toolbar or side-tab button does.
 * Spread and direction act on comics only; the next and previous book open at once, whatever
 * the auto-open setting says.
 *
 * @returns The action for each common binding.
 */
export const useCommonReaderActions = (): CommonActions => {
  const { t } = useTranslation();
  const theme = useTheme();
  const dispatch = useAppDispatch();
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const enableSpread = useAppSelector((state) => state.settings.reader.comic.enableSpread);
  const isHidden = useAppSelector(selectIsSidePaneHidden);
  const tabIndex = useAppSelector((state) => state.settings.layout.sidePane.tabIndex);
  const toggleBookmark = useToggleBookmark();
  const applySidePane = useApplySidePane();
  const toggleFullscreen = useToggleFullscreen();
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
    toggleBookmark: () => toggleBookmark(),
    toggleSidePane: () => applySidePane({ isHidden: !isHidden, tabIndex }),
    historyBack: () => {
      dispatch(goBackBookHistory());
    },
    historyForward: () => {
      dispatch(goForwardBookHistory());
    },
    nextBook: () => {
      dispatch(adjacentBookRequested({ direction: "next", source: "command" }));
    },
    previousBook: () => {
      dispatch(adjacentBookRequested({ direction: "previous", source: "command" }));
    },
    enterPane: ({ byKeyboard }) => enterPane(byKeyboard),
    returnToReader: () => returnToReader(),
    nextSidePanel: () => switchPanel(1),
    previousSidePanel: () => switchPanel(-1),
    toggleReaderBookshelf: ({ byKeyboard }) => {
      dispatch(setActiveView("bookshelf", byKeyboard));
    },
    openSettings: ({ byKeyboard }) => {
      void openSettingsWindow(t("common.settings"), byKeyboard, theme.palette.background.paper);
    },
    toggleFullscreen: () => {
      void toggleFullscreen();
    },
  };
};
