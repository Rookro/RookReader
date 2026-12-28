import { combineReducers } from "@reduxjs/toolkit";
import AdjacentBookReducer from "../features/BookReader/adjacentBook/adjacentBookSlice";
import BookmarkReducer from "../features/BookReader/bookmarkSlice";
import FileNavigatorReducer from "../features/BookReader/fileNavigatorSlice";
import OpenSeriesReducer from "../features/BookReader/openSeriesSlice";
import ReaderReducer from "../features/BookReader/slice";
import BookAdditionReducer from "../features/Bookshelf/additionSlice";
import BookshelfSelectionReducer from "../features/Bookshelf/selectionSlice";
import SeriesReducer from "../features/Bookshelf/seriesSlice";
import CollectionReducer from "../features/Bookshelf/slice";
import TagReducer from "../features/Bookshelf/tagSlice";
import HistoryReducer from "../features/History/slice";
import ViewReducer from "../features/MainView/slice";
import SettingsReducer from "../features/Settings/slice";
import ErrorNotificationReducer from "./errorNotificationSlice";

export const rootReducer = combineReducers({
  reader: ReaderReducer,
  adjacentBook: AdjacentBookReducer,
  fileNavigator: FileNavigatorReducer,
  bookmark: BookmarkReducer,
  openSeries: OpenSeriesReducer,
  view: ViewReducer,
  history: HistoryReducer,
  collection: CollectionReducer,
  tag: TagReducer,
  series: SeriesReducer,
  bookshelfSelection: BookshelfSelectionReducer,
  bookAddition: BookAdditionReducer,
  settings: SettingsReducer,
  errorNotification: ErrorNotificationReducer,
});
