import { configureStore } from "@reduxjs/toolkit";
import {
  useSelector as rawUseSelector,
  type TypedUseSelectorHook,
  useDispatch,
  useStore,
} from "react-redux";
import { createAdjacentBookListener } from "../features/BookReader/adjacentBook/adjacentBookListener";
import type { ThunkExtra } from "./createCommandThunk";
import { loggerMiddleware } from "./middleware/loggerMiddleware";
import { createReadingStateMiddleware } from "./middleware/readingStateMiddleware";
import { rootReducer } from "./rootReducer";

export type RootState = ReturnType<typeof rootReducer>;

export const createStore = (preloadedState?: Partial<RootState>) => {
  const readingState = createReadingStateMiddleware();
  const adjacentBook = createAdjacentBookListener();
  const extraArgument: ThunkExtra = {
    readingState: {
      flush: readingState.flush,
      discard: readingState.discard,
      syncHistoryEpoch: readingState.syncHistoryEpoch,
    },
  };
  const store = configureStore({
    reducer: rootReducer,
    preloadedState,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument } })
        .prepend(adjacentBook.middleware)
        .concat(readingState.middleware)
        .concat(loggerMiddleware),
  });
  // The flush and epoch sync ride on the store so window lifecycle and event hooks can reach them.
  return Object.assign(store, {
    flushReadingState: readingState.flush,
    syncReadingHistoryEpoch: readingState.syncHistoryEpoch,
  });
};

export type AppStore = ReturnType<typeof createStore>;
export type AppDispatch = AppStore["dispatch"];

export const useAppSelector: TypedUseSelectorHook<RootState> = rawUseSelector;
export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppStore = () => useStore() as AppStore;
