import { ThemeProvider } from "@mui/material";
import { configureStore } from "@reduxjs/toolkit";
import { type RenderOptions, render } from "@testing-library/react";
import i18n from "i18next";
import type React from "react";
import type { ReactElement } from "react";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { Provider } from "react-redux";
import { DEFAULT_SHORTCUTS } from "../bindings/bindings";
import NotificationProvider from "../components/ui/Notification/NotificationContext";
import { createAdjacentBookListener } from "../features/BookReader/adjacentBook/adjacentBookListener";
import { initialAdjacentBookState } from "../features/BookReader/adjacentBook/adjacentBookSlice";
import { BookshelfKeyboardProvider } from "../features/Bookshelf/BookshelfKeyboardContext";
import { defaultSettings } from "../features/Settings/settingsStore";
import { SidePaneFocusProvider } from "../features/SidePane/SidePaneFocusContext";
import { ViewShownContext } from "../hooks/useViewShown";
import translationEnUs from "../i18n/locales/en-US.json";
import translationJaJp from "../i18n/locales/ja-JP.json";
import type { ThunkExtra } from "../store/createCommandThunk";
import { rootReducer } from "../store/rootReducer";
import { useAppSelector } from "../store/store";
import type {
  AppSettings,
  ShortcutScope,
  ShortcutSettings,
  ShortcutsPatch,
} from "../types/AppSettings";
import { mockTauri } from "./mocks/tauri";
import { testTheme } from "./theme";

// Create a lightweight i18n instance for testing with actual resources
export const testI18n = i18n.createInstance();
testI18n.use(initReactI18next).init({
  lng: "en-US",
  fallbackLng: "en-US",
  ns: ["translation"],
  defaultNS: "translation",
  interpolation: { escapeValue: false },
  resources: {
    "en-US": { translation: translationEnUs },
    "ja-JP": { translation: translationJaJp },
  },
});

export type RootState = ReturnType<typeof rootReducer>;
export type AppStore = ReturnType<typeof createTestStore>;

interface ExtendedRenderOptions extends Omit<RenderOptions, "queries"> {
  preloadedState?: Partial<RootState>;
  store?: AppStore;
  /** The view the rendered UI belongs to; it is shown while the store's `activeView` is this view. */
  view?: "reader" | "bookshelf";
}

/** Shows `view`'s context while the store's active view is `view`, as `MainView` does. */
function ViewShownFromStore({
  view,
  children,
}: {
  view: "reader" | "bookshelf";
  children: React.ReactNode;
}): ReactElement {
  const shown = useAppSelector((state) => state.view.activeView === view);
  return <ViewShownContext value={shown}>{children}</ViewShownContext>;
}

export function createBasePreloadedState(): RootState {
  return {
    settings: structuredClone(defaultSettings),
    view: {
      activeView: "reader",
      enteredByKeyboard: false,
      isFullscreen: false,
      isOverlayPanelOpen: false,
    },
    reader: {
      history: [],
      historyIndex: -1,
      entries: [],
      index: 0,
      isSpreadShifted: false,
      isSpreadDisplayed: false,
      isLoupeEnabled: false,
      readingDirection: null,
      isNovel: false,
      hasPreviews: false,
      novelDirection: null,
      tooLongCfi: null,
      isLoading: false,
      loadRequestId: null,
      loadFailed: false,
      isDirectory: false,
      book: null,
      cfi: null,
      origin: null,
      originHistory: [],
      pendingInitialPosition: null,
      entersWhenEmpty: false,
      novelStart: null,
      isRestoringLastBook: false,
      actionNotice: null,
    },
    fileNavigator: {
      history: [],
      historyIndex: -1,
      entries: [],
      hasPages: false,
      searchText: "",
      isLoading: false,
      requestId: null,
      pendingPath: null,
      loadedPath: null,
    },
    collection: {
      collections: [],
      selectedId: null,
      books: [],
      booksCollection: null,
      booksRequestId: null,
      isRefreshing: false,
      status: "idle",
      searchText: "",
    },
    bookmark: { bookId: null, bookmarks: [], status: "idle", pendingAdds: [], changeCount: 0 },
    openSeries: { seriesId: null, books: [], status: "idle", requestId: null },
    tag: { tags: [], selectedId: null },
    series: {
      series: [],
      selectedId: null,
      status: "idle",
    },
    bookshelfSelection: { selectedIds: {}, selectedCount: 0, anchorBookId: null, shiftRun: null },
    bookAddition: { batches: {} },
    history: { recentlyReadBooks: [], status: "idle", holdsOrder: false },
    errorNotification: { pending: [] },
    adjacentBook: structuredClone(initialAdjacentBookState),
  };
}

/** A {@link ThunkExtra} with no reading-state write to wait for. */
export const idleThunkExtra: ThunkExtra = {
  readingState: {
    flush: () => Promise.resolve(),
    discard: () => Promise.resolve(),
    syncHistoryEpoch: () => {},
  },
};

export function createTestStore(
  preloadedState?: Partial<RootState>,
  extra: ThunkExtra = idleThunkExtra,
) {
  const store = configureStore({
    reducer: rootReducer,
    preloadedState,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument: extra } }).prepend(
        createAdjacentBookListener().middleware,
      ),
  });
  // Tests build the store without the reading-state middleware; `extra` stands in for it.
  return Object.assign(store, {
    flushReadingState: extra.readingState.flush,
    syncReadingHistoryEpoch: extra.readingState.syncHistoryEpoch,
  });
}

/** A promise whose settling the test controls. */
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Recursively merges `patch` into a clone of `base` (mirrors the backend deep-merge). */
function deepMerge<T>(base: T, patch: unknown): T {
  if (
    typeof base !== "object" ||
    base === null ||
    typeof patch !== "object" ||
    patch === null ||
    Array.isArray(patch)
  ) {
    return (patch as T) ?? base;
  }
  const result = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    result[key] = deepMerge(result[key], value);
  }
  return result as T;
}

/**
 * Merges a settings patch into `base` as the backend does: a deep merge, except that
 * `shortcuts` follows its merge-patch rules (a `null` scope becomes `{}`, a `null` command
 * loses its override, and a list replaces the old one unless it equals the default, which
 * drops the override).
 *
 * @param base - The current settings.
 * @param patch - The patch `set_settings` received.
 * @returns The merged settings.
 */
export function deepMergeSettings(base: AppSettings, patch: unknown): AppSettings {
  const { shortcuts, ...rest } = (patch ?? {}) as { shortcuts?: ShortcutsPatch };
  const merged = deepMerge(base, rest);
  if (shortcuts === undefined) {
    return merged;
  }
  const scopes: Record<string, Record<string, string[] | undefined>> = { ...merged.shortcuts };
  for (const [scope, commands] of Object.entries(shortcuts)) {
    const result: Record<string, string[] | undefined> =
      commands === null ? {} : { ...scopes[scope] };
    const defaults = DEFAULT_SHORTCUTS[scope as ShortcutScope] as
      | Readonly<Record<string, readonly string[]>>
      | undefined;
    for (const [command, combos] of Object.entries(commands ?? {})) {
      if (combos === null || JSON.stringify(combos) === JSON.stringify(defaults?.[command])) {
        delete result[command];
      } else if (combos) {
        result[command] = combos;
      }
    }
    scopes[scope] = result;
  }
  return { ...merged, shortcuts: scopes as ShortcutSettings };
}

/**
 * Configures `invoke` so `get_settings`/`set_settings` behave like the backend in tests:
 * `get_settings` returns `base`, and `set_settings` deep-merges the patch into `base` and
 * returns the merged settings (which the slice then adopts). Other commands return `undefined`.
 *
 * @param base - The settings the fake backend starts from (defaults to {@link defaultSettings}).
 * @param options - `stateful`: each `set_settings` merges into the result of the previous one,
 * so sequential edits accumulate.
 */
export function mockSettingsCommands(
  base: AppSettings = defaultSettings,
  { stateful = false }: { stateful?: boolean } = {},
) {
  let current = structuredClone(base);
  mockTauri.invoke.mockImplementation((command: string, args?: Record<string, unknown>) => {
    if (command === "get_settings") {
      return Promise.resolve(structuredClone(stateful ? current : base));
    }
    if (command === "set_settings") {
      const merged = deepMergeSettings(structuredClone(stateful ? current : base), args?.patch);
      if (stateful) {
        current = structuredClone(merged);
      }
      return Promise.resolve(merged);
    }
    return Promise.resolve(undefined);
  });
}

/** The reader's four side-pane tabs. */
const TEST_TAB_IDS = [0, 1, 2, 3];

/** The providers every component test renders under, for `render` and `renderHook` alike. */
export function createTestWrapper({
  preloadedState = {},
  store = createTestStore(preloadedState),
  view,
}: Pick<ExtendedRenderOptions, "preloadedState" | "store" | "view"> = {}) {
  // biome-ignore lint/correctness/noComponentHookFactories: the wrapper closes over the per-test store
  return function Wrapper({ children }: { children: React.ReactNode }): ReactElement {
    const providers = (
      <SidePaneFocusProvider tabIds={TEST_TAB_IDS}>
        <BookshelfKeyboardProvider isActive={false}>{children}</BookshelfKeyboardProvider>
      </SidePaneFocusProvider>
    );
    return (
      <Provider store={store}>
        <ThemeProvider theme={testTheme}>
          <I18nextProvider i18n={testI18n}>
            <NotificationProvider>
              {view ? <ViewShownFromStore view={view}>{providers}</ViewShownFromStore> : providers}
            </NotificationProvider>
          </I18nextProvider>
        </ThemeProvider>
      </Provider>
    );
  };
}

export function renderWithProviders(
  ui: ReactElement,
  {
    preloadedState = {},
    store = createTestStore(preloadedState),
    view,
    ...renderOptions
  }: ExtendedRenderOptions = {},
) {
  return {
    store,
    ...render(ui, { wrapper: createTestWrapper({ store, view }), ...renderOptions }),
  };
}
