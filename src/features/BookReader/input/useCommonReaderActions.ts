import { useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { useToggleFullscreen } from "../../MainView/hooks/useToggleFullscreen";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { useApplySidePane } from "../../SidePane/hooks/useApplySidePane";
import { useSidePaneFocus } from "../../SidePane/SidePaneFocusContext";
import { selectBarsHidden, selectIsSidePaneHidden } from "../../SidePane/selectors";
import { adjacentBookRequested } from "../adjacentBook/adjacentBookSlice";
import { useToggleBookmark } from "../hooks/useToggleBookmark";
import {
  actionNoticeShown,
  goBackBookHistory,
  goForwardBookHistory,
  toggleReadingDirection,
  toggleSpreadShift,
} from "../slice";
import type { ActionNoticeKind } from "../types/ActionNotice";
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
  const store = useAppStore();

  /** Tells what a command changed while the toolbar, which shows it too, is hidden. */
  const tell = async (change: ActionNoticeKind | null | Promise<ActionNoticeKind | null>) => {
    const canTell = () => !store.getState().reader.isLoading && selectBarsHidden(store.getState());
    const { loadRequestId } = store.getState().reader;
    // Asked again after the wait: until then the book or the screen may have changed.
    const couldTell = canTell();
    const kind = await change;
    const isSameBook = store.getState().reader.loadRequestId === loadRequestId;
    if (kind && isSameBook && couldTell && canTell()) {
      dispatch(actionNoticeShown(kind));
    }
  };
  const saveSpread = async (enableSpread: boolean): Promise<ActionNoticeKind | null> => {
    const result = await dispatch(
      updateSettings({ key: "reader", value: { comic: { enableSpread } } }),
    );
    if (!updateSettings.fulfilled.match(result)) {
      return null;
    }
    return result.payload.reader.comic.enableSpread ? "spread" : "single-page";
  };
  const changeBookmark = async (): Promise<ActionNoticeKind | null> => {
    const done = await toggleBookmark();
    return done && `bookmark-${done}`;
  };

  return {
    toggleSpread: () => {
      if (!isNovel) {
        void tell(saveSpread(!enableSpread));
      }
    },
    shiftSpread: () => {
      if (!isNovel && enableSpread) {
        // The new state is in the store at once, before it is saved with the book.
        dispatch(toggleSpreadShift());
        void tell(store.getState().reader.isSpreadShifted ? "spread-shifted" : "spread-reset");
      }
    },
    toggleDirection: () => {
      if (!isNovel) {
        dispatch(toggleReadingDirection());
        const { readingDirection } = store.getState().reader;
        void tell(readingDirection && `direction-${readingDirection}`);
      }
    },
    toggleBookmark: () => {
      void tell(changeBookmark());
    },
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
