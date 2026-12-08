import { homeDir } from "@tauri-apps/api/path";
import { warn } from "@tauri-apps/plugin-log";
import { useCallback, useMemo } from "react";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../../store/store";
import {
  goBackNavigatorHistory,
  goForwardNavigatorHistory,
  loadDirectory,
  setSearchText,
} from "../../fileNavigatorSlice";

/** The File Navigator's moves through its folder history, shared by the buttons and the keys. */
export interface FileNavigatorNavigation {
  /**
   * Awaits the home folder, clears the search and loads the folder; resolves `false` when the home
   * folder could not be read, which is logged.
   */
  goHome: () => Promise<boolean>;
  /** Moves back and loads that folder at once; `false` at the start of the history. */
  goBack: () => boolean;
  /** Moves forward and loads that folder at once; `false` at the end of the history. */
  goForward: () => boolean;
  /** Reads the current folder again. */
  refresh: () => void;
}

/**
 * Provides the File Navigator's home, back, forward and refresh moves.
 *
 * @returns The moves.
 */
export const useFileNavigatorCommands = (): FileNavigatorNavigation => {
  const homeDirectory = useAppSelector((state) => state.settings.fileNavigator.homeDirectory);
  const dispatch = useAppDispatch();
  const store = useAppStore();

  const goHome = useCallback(async () => {
    let dirPath: string;
    try {
      dirPath = homeDirectory || (await homeDir());
    } catch (e) {
      warn(`Failed to get the home directory. Error: ${e}.`);
      return false;
    }
    dispatch(setSearchText(""));
    dispatch(loadDirectory({ dirPath }));
    return true;
  }, [dispatch, homeDirectory]);

  // Moving the history alone leaves the listing to a later effect, so the target is loaded here:
  // a focus request made right after then waits for that load.
  const goBack = useCallback(() => {
    const { history, historyIndex } = store.getState().fileNavigator;
    const target = history[historyIndex - 1];
    if (target === undefined) {
      return false;
    }
    dispatch(goBackNavigatorHistory());
    dispatch(loadDirectory({ dirPath: target, forceUpdate: true }));
    return true;
  }, [dispatch, store]);

  const goForward = useCallback(() => {
    const { history, historyIndex } = store.getState().fileNavigator;
    const target = history[historyIndex + 1];
    if (target === undefined) {
      return false;
    }
    dispatch(goForwardNavigatorHistory());
    dispatch(loadDirectory({ dirPath: target, forceUpdate: true }));
    return true;
  }, [dispatch, store]);

  const refresh = useCallback(() => {
    const { history, historyIndex } = store.getState().fileNavigator;
    const dirPath = history[historyIndex];
    if (dirPath) {
      dispatch(loadDirectory({ dirPath, forceUpdate: true }));
    }
  }, [dispatch, store]);

  return useMemo(
    () => ({ goHome, goBack, goForward, refresh }),
    [goHome, goBack, goForward, refresh],
  );
};
