import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../bindings/api";
import type { BookWithState, Collection, Series, Tag } from "../../domain/entities";
import {
  bookOpened,
  booksSeriesUpdated,
  booksTagsUpdated,
  bookThumbnailUpdated,
  readingProgressChanged,
} from "../../store/actions";
import {
  createMockBookmark,
  createMockBookWithState,
  createMockCollection,
  createMockSeries,
  createMockTag,
} from "../../test/factories";
import {
  type AppStore,
  createBasePreloadedState,
  createTestStore,
  deferred,
} from "../../test/utils";
import { CommandError, ErrorCode } from "../../types/Error";
import { selectBookAdditionProgress } from "./additionSlice";
import seriesReducer, {
  addSeries,
  fetchSeries,
  removeSeries,
  renameSeries,
  setSelectedSeriesId,
  updateBooksSeries,
  updateSeriesOrdersThunk,
} from "./seriesSlice";
import collectionReducer, {
  addBooksToBookshelf,
  addCollection,
  deleteBooksFromCollection,
  fetchBooksInSelectedCollection,
  fetchCollections,
  removeCollection,
  setCollectionsForBooks,
  setSearchText,
  setSelectedCollection,
  updateCollection,
} from "./slice";
import tagReducer, {
  addTag,
  fetchTags,
  removeTag,
  setSelectedTag,
  updateBooksTags,
  updateTag,
} from "./tagSlice";

describe("CollectionReducer", () => {
  let store: AppStore;

  const collectionInitialState = {
    searchText: "",
    collections: [] as Collection[],
    selectedId: null as number | null,
    books: [] as BookWithState[],
    booksCollection: null as { id: number | null } | null,
    booksRequestId: null as string | null,
    isRefreshing: false,
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    store = createTestStore();
  });

  // Verify that initial state is set correctly
  it("should handle initial state", () => {
    expect(collectionReducer(undefined, { type: "unknown" })).toEqual(collectionInitialState);
  });

  // Verify that search text is set correctly
  it("should handle setSearchText", () => {
    const nextState = collectionReducer(collectionInitialState, setSearchText("query"));
    expect(nextState.searchText).toBe("query");
  });

  // Verify that readingProgressChanged patches the matching book in place.
  it("should patch the matching book on readingProgressChanged", () => {
    const state = {
      ...collectionInitialState,
      books: [
        createMockBookWithState({ id: 1, lastReadPageIndex: 0 }),
        createMockBookWithState({ id: 2, lastReadPageIndex: 5 }),
      ],
    };
    const nextState = collectionReducer(
      state,
      readingProgressChanged({
        bookId: 2,
        lastReadPageIndex: 9,
        cfi: null,
        progress: null,
        lastOpenedAt: "2026-07-04T10:00:00Z",
      }),
    );
    expect(nextState.books[0].lastReadPageIndex).toBe(0);
    expect(nextState.books[1].lastReadPageIndex).toBe(9);
    expect(nextState.books[1].lastOpenedAt).toBe("2026-07-04T10:00:00Z");
  });

  // A progress update without a timestamp does not blank the listed one.
  it("should keep lastOpenedAt when readingProgressChanged carries none", () => {
    const state = {
      ...collectionInitialState,
      books: [
        createMockBookWithState({
          id: 1,
          lastReadPageIndex: 0,
          lastOpenedAt: "2026-07-01T09:00:00Z",
        }),
      ],
    };
    const nextState = collectionReducer(
      state,
      readingProgressChanged({
        bookId: 1,
        lastReadPageIndex: 4,
        cfi: null,
        progress: null,
        lastOpenedAt: null,
      }),
    );
    expect(nextState.books[0].lastReadPageIndex).toBe(4);
    expect(nextState.books[0].lastOpenedAt).toBe("2026-07-01T09:00:00Z");
  });

  it("should patch the matching book's position on readingProgressChanged", () => {
    const state = {
      ...collectionInitialState,
      books: [createMockBookWithState({ id: 2, cfi: null })],
    };
    const nextState = collectionReducer(
      state,
      readingProgressChanged({
        bookId: 2,
        lastReadPageIndex: 3,
        cfi: "epubcfi(/6/8!/4/2/1:0)",
        progress: 0.5,
        lastOpenedAt: null,
      }),
    );
    expect(nextState.books[0].cfi).toBe("epubcfi(/6/8!/4/2/1:0)");
    expect(nextState.books[0].progress).toBe(0.5);
  });

  // Verify that readingProgressChanged for an unknown book id is a no-op.
  it("should ignore readingProgressChanged for an unknown book id", () => {
    const state = {
      ...collectionInitialState,
      books: [createMockBookWithState({ id: 1, lastReadPageIndex: 3 })],
    };
    const nextState = collectionReducer(
      state,
      readingProgressChanged({
        bookId: 999,
        lastReadPageIndex: 42,
        cfi: null,
        progress: null,
        lastOpenedAt: "2026-07-04T10:00:00Z",
      }),
    );
    expect(nextState.books[0].lastReadPageIndex).toBe(3);
  });

  describe("an opened book", () => {
    it.each([[{ id: 5 }], [{ id: null }]])(
      "replaces a listed book on bookOpened (booksCollection %o)",
      (booksCollection) => {
        const state = {
          ...collectionInitialState,
          booksCollection,
          books: [createMockBookWithState({ id: 1, displayName: "Old" })],
        };
        const nextState = collectionReducer(
          state,
          bookOpened({
            book: createMockBookWithState({ id: 1, displayName: "New" }),
            updateHistory: true,
          }),
        );
        expect(nextState.books.map((b) => b.displayName)).toEqual(["New"]);
      },
    );

    it.each([
      ["all books loaded", { id: null }, null, [1, 2]],
      ["nothing loaded yet", null, null, [1]],
      ["a collection shown", { id: 5 }, 5, [1]],
    ] as const)(
      "adds an unlisted book on bookOpened only while all books are loaded (%s)",
      (_, booksCollection, selectedId, ids) => {
        const state = {
          ...collectionInitialState,
          booksCollection,
          selectedId,
          books: [createMockBookWithState({ id: 1 })],
        };
        const nextState = collectionReducer(
          state,
          bookOpened({ book: createMockBookWithState({ id: 2 }), updateHistory: true }),
        );
        expect(nextState.books.map((b) => b.id)).toEqual(ids);
      },
    );

    it("sets the thumbnail of a listed book on bookThumbnailUpdated", () => {
      const state = {
        ...collectionInitialState,
        books: [createMockBookWithState({ id: 1, thumbnailPath: null })],
      };
      const nextState = collectionReducer(
        state,
        bookThumbnailUpdated({ bookId: 1, thumbnailPath: "/t.jpg" }),
      );
      expect(nextState.books[0].thumbnailPath).toBe("/t.jpg");
      expect(
        collectionReducer(state, bookThumbnailUpdated({ bookId: 9, thumbnailPath: "/t.jpg" })),
      ).toEqual(state);
    });
  });

  describe("grid stays mounted while books reload", () => {
    const initial = collectionReducer(undefined, { type: "unknown" });

    // Scrolling deep into a shelf and tagging a book must not reset the grid to the top
    it("keeps the grid when the same shelf refetches", () => {
      const loaded = {
        ...initial,
        selectedId: 1,
        booksCollection: { id: 1 },
        status: "succeeded" as const,
      };
      const state = collectionReducer(loaded, fetchBooksInSelectedCollection.pending("r2", 1));
      expect(state.status).toBe("succeeded");
      expect(state.isRefreshing).toBe(true);
    });

    it("shows loading when another shelf is fetched", () => {
      const loaded = {
        ...initial,
        selectedId: 2,
        booksCollection: { id: 1 },
        status: "succeeded" as const,
      };
      expect(
        collectionReducer(loaded, fetchBooksInSelectedCollection.pending("r2", 2)).status,
      ).toBe("loading");
    });

    it("drops an older response for the same shelf", () => {
      let state: typeof initial = { ...initial, selectedId: 1, booksCollection: { id: 1 } };
      state = collectionReducer(state, fetchBooksInSelectedCollection.pending("r1", 1));
      state = collectionReducer(state, fetchBooksInSelectedCollection.pending("r2", 1));
      state = collectionReducer(
        state,
        fetchBooksInSelectedCollection.fulfilled([createMockBookWithState({ id: 9 })], "r1", 1),
      );
      expect(state.books).toEqual(initial.books);
      expect(state.isRefreshing).toBe(true);
    });

    // A failed load holds no shelf's books, so the next load of any shelf shows the spinner
    it("forgets which shelf it holds after a failed load", () => {
      let state: typeof initial = { ...initial, selectedId: 1, booksCollection: { id: 1 } };
      state = collectionReducer(state, fetchBooksInSelectedCollection.pending("r1", 1));
      state = collectionReducer(
        state,
        fetchBooksInSelectedCollection.rejected(null, "r1", 1, { code: ErrorCode.database }),
      );
      expect(state.booksCollection).toBeNull();
      expect(collectionReducer(state, fetchBooksInSelectedCollection.pending("r2", 1)).status).toBe(
        "loading",
      );
    });

    it.each([
      ["addCollection", addCollection.pending("r", { name: "n", iconId: "i" })],
      [
        "deleteBooksFromCollection",
        deleteBooksFromCollection.pending("r", { bookIds: [1], collectionId: null }),
      ],
      [
        "addBooksToBookshelf",
        addBooksToBookshelf.pending("r", { collectionId: 1, seriesId: null, paths: ["/b.zip"] }),
      ],
      ["removeCollection", removeCollection.pending("r", 1)],
      ["fetchCollections", fetchCollections.pending("r")],
    ])("%s does not blank the grid", (_, action) => {
      const loaded = { ...initial, status: "succeeded" as const };
      expect(collectionReducer(loaded, action).status).toBe("succeeded");
    });
  });

  describe("Async Thunk Integration Tests", () => {
    // Verify state update when rejected actions have undefined payload
    it("should handle rejected actions with undefined payload", () => {
      const action = { type: addCollection.rejected.type, payload: undefined };
      const nextState = collectionReducer(collectionInitialState, action);
      expect(nextState.status).toBe("idle");
    });

    describe("Collection Thunks", () => {
      // Verify that collection list is updated on success
      it("fetchCollections should update state with fetched collections on success", async () => {
        const mockCollections = [createMockCollection({ id: 1, name: "BS1" })];
        vi.mocked(api.getAllCollections).mockResolvedValue(mockCollections);

        await store.dispatch(fetchCollections());

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
      });

      // Verify handling of CommandError when fetching collections
      it("fetchCollections should handle CommandError", async () => {
        const mockError = new CommandError(ErrorCode.io, "failed");
        vi.mocked(api.getAllCollections).mockRejectedValue(mockError);

        await store.dispatch(fetchCollections());

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.io },
        ]);
      });

      // Verify error handling when collection fetching fails
      it("fetchCollections should handle generic Error and clear collections", async () => {
        const mockError = new Error("failed");
        vi.mocked(api.getAllCollections).mockRejectedValue(mockError);

        // Pre-fill state to verify clearing
        const preloadedState = {
          collection: {
            ...collectionInitialState,
            collections: [createMockCollection()],
          },
        };
        store = createTestStore(preloadedState);

        await store.dispatch(fetchCollections());

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.other },
        ]);
        expect(state.collections).toEqual([]);
      });

      // Verify state update on successful collection creation
      it("addCollection should append the created collection without duplicating existing IDs", async () => {
        const mockCollection = createMockCollection({ id: 1, name: "New BS" });
        vi.mocked(api.createCollection).mockResolvedValue(mockCollection);

        await store.dispatch(addCollection({ name: "New BS", iconId: "folder" }));
        await store.dispatch(addCollection({ name: "New BS", iconId: "folder" }));

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(state.collections).toEqual([mockCollection]);
      });

      it("updateCollection should replace the collection at its place", async () => {
        const collections = [
          createMockCollection({ id: 1, name: "One" }),
          createMockCollection({ id: 2, name: "Two" }),
        ];
        const base = createBasePreloadedState().collection;
        store = createTestStore({ collection: { ...base, collections, selectedId: 1 } });
        const changed = createMockCollection({ id: 1, name: "Uno", iconId: "book" });
        vi.mocked(api.updateCollection).mockResolvedValue(changed);

        await store.dispatch(updateCollection({ id: 1, name: "Uno", iconId: "book" }));

        expect(api.updateCollection).toHaveBeenCalledWith(1, "Uno", "book");
        expect(store.getState().collection.collections).toEqual([changed, collections[1]]);
        expect(store.getState().collection.selectedId).toBe(1);
      });

      it("updateCollection should report a failure and change nothing", async () => {
        const collections = [createMockCollection({ id: 1, name: "One" })];
        const base = createBasePreloadedState().collection;
        store = createTestStore({ collection: { ...base, collections } });
        vi.mocked(api.updateCollection).mockRejectedValue(
          new CommandError(ErrorCode.database, "db fail"),
        );

        await store.dispatch(updateCollection({ id: 1, name: "Uno", iconId: "book" }));

        expect(store.getState().collection.collections).toEqual(collections);
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.database },
        ]);
      });

      // Verify handling of CommandError during collection creation
      it("addCollection should handle CommandError", async () => {
        const mockError = new CommandError(ErrorCode.io, "io error");
        vi.mocked(api.createCollection).mockRejectedValue(mockError);

        await store.dispatch(addCollection({ name: "Existing BS", iconId: "folder" }));

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.io },
        ]);
      });

      // Verify handling of generic Error during collection creation
      it("addCollection should handle generic Error", async () => {
        const mockError = new Error("unknown error");
        vi.mocked(api.createCollection).mockRejectedValue(mockError);

        await store.dispatch(addCollection({ name: "Error BS", iconId: "folder" }));

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.other },
        ]);
      });

      // Verify error handling when collection removal fails with no payload
      // Verify error handling when collection removal fails with no payload
      it("removeCollection should handle failure with no payload", async () => {
        vi.mocked(api.deleteCollection).mockImplementation(() => {
          throw new Error("fail");
        });

        await store.dispatch(removeCollection(1));

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.other },
        ]);
      });

      // Verify that selectedId is reset if the selected collection is deleted
      it("removeCollection should update selectedId if deleted", async () => {
        const preloadedState = {
          collection: structuredClone(collectionInitialState),
        };
        preloadedState.collection.selectedId = 1;

        store = createTestStore(preloadedState);
        vi.mocked(api.deleteCollection).mockResolvedValue(null);
        vi.mocked(api.getAllCollections).mockResolvedValue([]);

        await store.dispatch(removeCollection(1));

        const state = store.getState().collection;
        expect(state.selectedId).toBeNull();
      });

      // Verify that selectedId is maintained if a different collection is deleted
      it("removeCollection should not change selectedId if different ID deleted", async () => {
        const preloadedState = {
          collection: structuredClone(collectionInitialState),
        };
        preloadedState.collection.selectedId = 2;

        store = createTestStore(preloadedState);
        vi.mocked(api.deleteCollection).mockResolvedValue(null);

        await store.dispatch(removeCollection(1));

        const state = store.getState().collection;
        expect(state.selectedId).toBe(2);
      });

      // Verify error handling when collection removal fails
      it("removeCollection should handle generic failure", async () => {
        vi.mocked(api.deleteCollection).mockRejectedValue(new Error());

        await store.dispatch(removeCollection(1));

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.other },
        ]);
      });

      // Verify CommandError handling when collection removal fails
      it("removeCollection should handle CommandError", async () => {
        const mockError = new CommandError(ErrorCode.database, "db fail");
        vi.mocked(api.deleteCollection).mockRejectedValue(mockError);

        await store.dispatch(removeCollection(1));

        const state = store.getState().collection;
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.database },
        ]);
      });

      // Verify that selecting a collection updates selectedId (the fetch is driven
      // separately by the useLibrarySync effect that watches selectedId).
      it("setSelectedCollection should update selectedId", () => {
        const selected = collectionReducer(collectionInitialState, setSelectedCollection(3));
        expect(selected.selectedId).toBe(3);

        const cleared = collectionReducer(selected, setSelectedCollection(null));
        expect(cleared.selectedId).toBeNull();
      });

      // Verify that a stale fetch response for a shelf the user already left is ignored.
      it("fetchBooksInSelectedCollection ignores a stale response for a superseded shelf", async () => {
        const currentBooks = [createMockBookWithState({ id: 1, displayName: "current" })];
        const staleBooks = [createMockBookWithState({ id: 99, displayName: "stale" })];
        // The user is now on shelf 2 with its books already loaded.
        const preloadedState = {
          collection: {
            ...collectionInitialState,
            selectedId: 2,
            books: currentBooks,
          },
        };
        store = createTestStore(preloadedState);

        // A slow fetch for the previous shelf (1) finally resolves.
        vi.mocked(api.getBooksByCollection).mockResolvedValue(staleBooks);
        await store.dispatch(fetchBooksInSelectedCollection(1));

        // Shelf 2's books are preserved, not overwritten by the stale shelf-1 response.
        const state = store.getState().collection;
        expect(state.books).toEqual(currentBooks);
      });

      it("addBooksToBookshelf calls registerBooks once with collectionId and seriesId", async () => {
        vi.mocked(api.registerBooks).mockResolvedValue({
          bookIds: [10, 11],
          alreadyPresent: 1,
          failures: [],
        });

        const action = await store.dispatch(
          addBooksToBookshelf({ collectionId: 1, seriesId: 7, paths: ["/a.zip", "/b"] }),
        );

        expect(action.payload).toEqual({ added: 1, alreadyThere: 1, failures: [] });
        expect(api.registerBooks).toHaveBeenCalledTimes(1);
        expect(api.registerBooks).toHaveBeenCalledWith(["/a.zip", "/b"], 1, 7, expect.anything());
        // Opening would install the book, which closes the reader threads of the book on
        // screen. Registering must never do that.
        expect(api.openBook).not.toHaveBeenCalled();
      });

      it("addBooksToBookshelf passes on the progress the backend reports", async () => {
        vi.mocked(api.registerBooks).mockReturnValue(new Promise(() => {}));

        store.dispatch(
          addBooksToBookshelf({ collectionId: null, seriesId: null, paths: ["/a.zip", "/b.zip"] }),
        );
        await waitFor(() => expect(api.registerBooks).toHaveBeenCalled());
        vi.mocked(api.registerBooks).mock.lastCall?.[3].onmessage(1);

        expect(selectBookAdditionProgress(store.getState())).toEqual({ done: 1, total: 2 });
      });

      it("addBooksToBookshelf moves the added books into the series it adds to", async () => {
        const preloadedState = createBasePreloadedState();
        preloadedState.reader.book = createMockBookWithState({ id: 10, seriesId: null });
        preloadedState.collection.books = [
          createMockBookWithState({ id: 10, seriesId: null }),
          createMockBookWithState({ id: 11, seriesId: null }),
        ];
        store = createTestStore(preloadedState);
        vi.mocked(api.registerBooks).mockResolvedValue({
          bookIds: [10, 11],
          alreadyPresent: 0,
          failures: [],
        });

        await store.dispatch(
          addBooksToBookshelf({ collectionId: null, seriesId: 7, paths: ["/a.zip", "/b.zip"] }),
        );

        expect(store.getState().reader.book?.seriesId).toBe(7);
        expect(store.getState().collection.books.map((b) => b.seriesId)).toEqual([7, 7]);
      });

      describe("leaves the open book's series alone", () => {
        const inSeries = () => createMockBookWithState({ id: 10, seriesId: 2, seriesOrder: 1 });

        beforeEach(() => {
          const preloadedState = createBasePreloadedState();
          preloadedState.reader.book = inSeries();
          store = createTestStore(preloadedState);
        });

        it("addBooksToBookshelf does not update the series without one", async () => {
          vi.mocked(api.registerBooks).mockResolvedValue({
            bookIds: [10],
            alreadyPresent: 0,
            failures: [],
          });

          await store.dispatch(
            addBooksToBookshelf({ collectionId: 1, seriesId: null, paths: ["/a.zip"] }),
          );

          expect(store.getState().reader.book).toEqual(inSeries());
        });

        it("addBooksToBookshelf does not update the series when nothing was added", async () => {
          vi.mocked(api.registerBooks).mockResolvedValue({
            bookIds: [],
            alreadyPresent: 0,
            failures: [],
          });

          await store.dispatch(addBooksToBookshelf({ collectionId: null, seriesId: 7, paths: [] }));

          expect(store.getState().reader.book).toEqual(inSeries());
        });

        it("addBooksToBookshelf does not update the series when registering fails", async () => {
          vi.mocked(api.registerBooks).mockRejectedValue(new CommandError(ErrorCode.io, "failed"));

          await store.dispatch(
            addBooksToBookshelf({ collectionId: null, seriesId: 7, paths: ["/a.zip"] }),
          );

          expect(store.getState().reader.book).toEqual(inSeries());
        });
      });

      it("addBooksToBookshelf maps per-path failures from registerBooks without error notifications", async () => {
        vi.mocked(api.registerBooks).mockResolvedValue({
          bookIds: [10],
          alreadyPresent: 0,
          failures: [
            {
              path: "/zips",
              error: { code: ErrorCode.emptyContainer, message: "empty", details: null },
            },
            { path: "/c.txt", error: { code: ErrorCode.other, message: "boom", details: null } },
          ],
        });

        const action = await store.dispatch(
          addBooksToBookshelf({
            collectionId: null,
            seriesId: null,
            paths: ["/a.zip", "/zips", "/c.txt"],
          }),
        );

        expect(action.payload).toEqual({
          added: 1,
          alreadyThere: 0,
          failures: [ErrorCode.emptyContainer, ErrorCode.other],
        });
        expect(store.getState().errorNotification.pending).toEqual([]);
      });

      it("addBooksToBookshelf reports a backend DB error as a bookshelf error notification", async () => {
        vi.mocked(api.registerBooks).mockRejectedValue(
          new CommandError(ErrorCode.database, "fk failed"),
        );

        await store.dispatch(
          addBooksToBookshelf({ collectionId: 99, seriesId: null, paths: ["/a.zip"] }),
        );

        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.database },
        ]);
      });

      it("deleteBooksFromCollection should remove books from the selected collection", async () => {
        vi.mocked(api.removeBooksFromCollection).mockResolvedValue(null);

        await store.dispatch(deleteBooksFromCollection({ bookIds: [10, 11], collectionId: 1 }));

        expect(api.removeBooksFromCollection).toHaveBeenCalledTimes(1);
        expect(api.removeBooksFromCollection).toHaveBeenCalledWith(1, [10, 11]);
        expect(store.getState().collection.status).toBe("idle");
      });

      it("deleteBooksFromCollection with collectionId: null should delete books from DB", async () => {
        vi.mocked(api.deleteBooks).mockResolvedValue(null);

        await store.dispatch(deleteBooksFromCollection({ bookIds: [10, 11], collectionId: null }));

        expect(api.deleteBooks).toHaveBeenCalledTimes(1);
        expect(api.deleteBooks).toHaveBeenCalledWith([10, 11]);
      });

      it("deleteBooksFromCollection with collectionId: null detaches the open book and clears its bookmarks", async () => {
        vi.mocked(api.deleteBooks).mockResolvedValueOnce(null);
        const preloaded = createBasePreloadedState();
        preloaded.reader.history = ["/books/open.zip"];
        preloaded.reader.historyIndex = 0;
        preloaded.reader.entries = ["p1", "p2"];
        preloaded.reader.index = 1;
        preloaded.reader.book = createMockBookWithState({ id: 10 });
        preloaded.bookmark = {
          bookId: 10,
          bookmarks: [createMockBookmark({ id: 1, bookId: 10 })],
          status: "succeeded",
          pendingAdds: [],
          changeCount: 0,
        };
        const testStore = createTestStore(preloaded);

        await testStore.dispatch(
          deleteBooksFromCollection({ bookIds: [10, 11], collectionId: null }),
        );

        const { reader, bookmark } = testStore.getState();
        expect(reader.book).toBeNull();
        expect(reader.entries).toEqual(["p1", "p2"]);
        expect(reader.index).toBe(1);
        expect(reader.history).toEqual(["/books/open.zip"]);
        expect(bookmark).toEqual({
          bookId: null,
          bookmarks: [],
          status: "idle",
          pendingAdds: [],
          changeCount: 0,
        });
      });

      it("deleteBooksFromCollection with collectionId: null leaves an unrelated open book intact", async () => {
        vi.mocked(api.deleteBooks).mockResolvedValueOnce(null);
        const preloaded = createBasePreloadedState();
        preloaded.reader.book = createMockBookWithState({ id: 10 });
        preloaded.bookmark = {
          bookId: 10,
          bookmarks: [createMockBookmark({ id: 1, bookId: 10 })],
          status: "succeeded",
          pendingAdds: [],
          changeCount: 0,
        };
        const testStore = createTestStore(preloaded);

        await testStore.dispatch(deleteBooksFromCollection({ bookIds: [99], collectionId: null }));

        expect(testStore.getState().reader.book?.id).toBe(10);
        expect(testStore.getState().bookmark.bookId).toBe(10);
        expect(testStore.getState().bookmark.bookmarks).toHaveLength(1);
      });

      it("deleteBooksFromCollection with empty bookIds leaves the open book intact", async () => {
        vi.mocked(api.deleteBooks).mockResolvedValueOnce(null);
        const preloaded = createBasePreloadedState();
        preloaded.reader.book = createMockBookWithState({ id: 10 });
        preloaded.bookmark = {
          bookId: 10,
          bookmarks: [createMockBookmark({ id: 1, bookId: 10 })],
          status: "succeeded",
          pendingAdds: [],
          changeCount: 0,
        };
        const testStore = createTestStore(preloaded);

        await testStore.dispatch(deleteBooksFromCollection({ bookIds: [], collectionId: null }));

        expect(testStore.getState().reader.book?.id).toBe(10);
        expect(testStore.getState().bookmark.bookId).toBe(10);
      });

      it("deleteBooksFromCollection with a specific collectionId does not detach the open book", async () => {
        vi.mocked(api.removeBooksFromCollection).mockResolvedValueOnce(null);
        const preloaded = createBasePreloadedState();
        preloaded.reader.book = createMockBookWithState({ id: 10 });
        preloaded.bookmark = {
          bookId: 10,
          bookmarks: [createMockBookmark({ id: 1, bookId: 10 })],
          status: "succeeded",
          pendingAdds: [],
          changeCount: 0,
        };
        const testStore = createTestStore(preloaded);

        await testStore.dispatch(deleteBooksFromCollection({ bookIds: [10], collectionId: 1 }));

        expect(testStore.getState().reader.book?.id).toBe(10);
        expect(testStore.getState().bookmark.bookId).toBe(10);
        expect(testStore.getState().bookmark.bookmarks).toHaveLength(1);
      });

      it("deleteBooksFromCollection does not detach the open book when api.deleteBooks fails", async () => {
        vi.mocked(api.deleteBooks).mockRejectedValueOnce(
          new CommandError(ErrorCode.database, "db error"),
        );
        const preloaded = createBasePreloadedState();
        preloaded.reader.book = createMockBookWithState({ id: 10 });
        preloaded.bookmark = {
          bookId: 10,
          bookmarks: [createMockBookmark({ id: 1, bookId: 10 })],
          status: "succeeded",
          pendingAdds: [],
          changeCount: 0,
        };
        const testStore = createTestStore(preloaded);

        await testStore.dispatch(deleteBooksFromCollection({ bookIds: [10], collectionId: null }));

        expect(testStore.getState().reader.book?.id).toBe(10);
        expect(testStore.getState().bookmark.bookId).toBe(10);
      });

      it("deleting books from the library drops their pending write and waits first", async () => {
        const discarded = deferred();
        const readingState = {
          flush: vi.fn(() => Promise.resolve()),
          discard: vi.fn(() => discarded.promise),
          syncHistoryEpoch: vi.fn(),
        };
        vi.mocked(api.deleteBooks).mockResolvedValueOnce(null);

        const deleting = createTestStore(undefined, { readingState }).dispatch(
          deleteBooksFromCollection({ bookIds: [10, 11], collectionId: null }),
        );
        await Promise.resolve();
        expect(readingState.discard).toHaveBeenCalledWith([10, 11]);
        expect(api.deleteBooks).not.toHaveBeenCalled();

        discarded.resolve();
        await deleting;
        expect(api.deleteBooks).toHaveBeenCalledWith([10, 11]);
      });

      // Passes on the old code too: it pins that a collection removal does not discard.
      it("removing books from a collection leaves the pending write alone", async () => {
        const readingState = {
          flush: vi.fn(() => Promise.resolve()),
          discard: vi.fn(() => Promise.resolve()),
          syncHistoryEpoch: vi.fn(),
        };
        vi.mocked(api.removeBooksFromCollection).mockResolvedValueOnce(null);

        await createTestStore(undefined, { readingState }).dispatch(
          deleteBooksFromCollection({ bookIds: [10, 11], collectionId: 1 }),
        );

        expect(readingState.discard).not.toHaveBeenCalled();
      });

      it("deleteBooksFromCollection should handle generic failure", async () => {
        vi.mocked(api.deleteBooks).mockRejectedValue(new Error());

        await store.dispatch(deleteBooksFromCollection({ bookIds: [10], collectionId: null }));

        expect(store.getState().collection.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.other },
        ]);
      });

      it("deleteBooksFromCollection should handle CommandError", async () => {
        const mockError = new CommandError(ErrorCode.database, "db error");
        vi.mocked(api.deleteBooks).mockRejectedValue(mockError);

        await store.dispatch(deleteBooksFromCollection({ bookIds: [10], collectionId: null }));

        expect(store.getState().collection.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.database },
        ]);
      });

      // Verify state update on successful fetching of books in selected collection
      it("fetchBooksInSelectedCollection should update state correctly", async () => {
        const mockBooks = [createMockBookWithState({ id: 1, filePath: "b1.zip" })];
        vi.mocked(api.getBooksByCollection).mockResolvedValue(mockBooks);

        // The response only applies when its arg matches the current selection.
        store.dispatch(setSelectedCollection(1));
        await store.dispatch(fetchBooksInSelectedCollection(1));

        const state = store.getState().collection;
        expect(state.books).toEqual(mockBooks);
      });

      // Verify that all books are fetched when fetchBooksInSelectedCollection is called with null
      it("fetchBooksInSelectedCollection(null) should fetch all books", async () => {
        const mockBooks = [createMockBookWithState({ id: 1 })];
        vi.mocked(api.getAllBooksWithState).mockResolvedValue(mockBooks);

        await store.dispatch(fetchBooksInSelectedCollection(null));

        const state = store.getState().collection;
        expect(state.books).toEqual(mockBooks);
      });

      // Verify error handling when book fetching in selected collection fails
      it("fetchBooksInSelectedCollection should handle generic failure and clear books", async () => {
        vi.mocked(api.getAllBooksWithState).mockRejectedValue(new Error());

        // Pre-fill state to verify clearing
        const preloadedState = {
          collection: {
            ...collectionInitialState,
            books: [createMockBookWithState()],
          },
        };
        store = createTestStore(preloadedState);

        await store.dispatch(fetchBooksInSelectedCollection(null));

        const state = store.getState().collection;
        expect(state.status).toBe("failed");
        expect(state.books).toEqual([]);
      });

      // Verify CommandError handling when book fetching in selected collection fails
      it("fetchBooksInSelectedCollection should handle CommandError", async () => {
        const mockError = new CommandError(ErrorCode.io, "io fail");
        vi.mocked(api.getAllBooksWithState).mockRejectedValue(mockError);

        await store.dispatch(fetchBooksInSelectedCollection(null));

        const state = store.getState().collection;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.io },
        ]);
      });

      it("a superseded book fetch fails silently", async () => {
        let failFetch: (reason: unknown) => void = () => {};
        vi.mocked(api.getAllBooksWithState)
          .mockReturnValueOnce(
            new Promise((_, reject) => {
              failFetch = reject;
            }),
          )
          .mockResolvedValueOnce([]);
        const first = store.dispatch(fetchBooksInSelectedCollection(null));
        await store.dispatch(fetchBooksInSelectedCollection(null));

        failFetch(new CommandError(ErrorCode.database, "locked"));
        await first;

        expect(store.getState().errorNotification.pending).toEqual([]);
      });

      // Selecting another collection starts no request, so only the selection tells.
      it("a book fetch for a collection the user left fails silently", async () => {
        let failFetch: (reason: unknown) => void = () => {};
        vi.mocked(api.getBooksByCollection).mockReturnValueOnce(
          new Promise((_, reject) => {
            failFetch = reject;
          }),
        );
        store.dispatch(setSelectedCollection(1));
        const first = store.dispatch(fetchBooksInSelectedCollection(1));
        store.dispatch(setSelectedCollection(2));

        failFetch(new CommandError(ErrorCode.database, "locked"));
        await first;

        expect(store.getState().collection.booksRequestId).toBe(first.requestId);
        expect(store.getState().errorNotification.pending).toEqual([]);
      });

      it("setCollectionsForBooks should save all books' collections in one batch call", async () => {
        vi.mocked(api.setCollectionsForBooks).mockResolvedValue(null);

        const updates = [
          { bookId: 1, collectionIds: [10, 20] },
          { bookId: 2, collectionIds: [] },
        ];
        const result = await store.dispatch(setCollectionsForBooks(updates));

        expect(setCollectionsForBooks.fulfilled.match(result)).toBe(true);
        expect(api.setCollectionsForBooks).toHaveBeenCalledTimes(1);
        expect(api.setCollectionsForBooks).toHaveBeenCalledWith(updates);
      });

      it("setCollectionsForBooks should report a failure without touching status", async () => {
        vi.mocked(api.setCollectionsForBooks).mockRejectedValue(
          new CommandError(ErrorCode.database, "db fail"),
        );

        await store.dispatch(setCollectionsForBooks([{ bookId: 1, collectionIds: [10] }]));

        const state = store.getState().collection;
        // A mutation never flips the grid into its loading state.
        expect(state.status).toBe("idle");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "bookshelf", code: ErrorCode.database },
        ]);
      });

      it("booksTagsUpdated patches matching books' tagIds in place", () => {
        const state = {
          ...collectionInitialState,
          books: [
            createMockBookWithState({ id: 1, tagIds: [1] }),
            createMockBookWithState({ id: 2, tagIds: [2] }),
          ],
        };
        const next = collectionReducer(state, booksTagsUpdated([{ bookId: 1, tagIds: [3, 4] }]));
        expect(next.books[0].tagIds).toEqual([3, 4]);
        expect(next.books[1].tagIds).toEqual([2]);
      });

      it("booksSeriesUpdated patches matching books' seriesId in place and clears seriesOrder on null", () => {
        const state = {
          ...collectionInitialState,
          books: [
            createMockBookWithState({ id: 1, seriesId: null, seriesOrder: null }),
            createMockBookWithState({ id: 2, seriesId: 5, seriesOrder: 2 }),
          ],
        };
        const assigned = collectionReducer(
          state,
          booksSeriesUpdated({ bookIds: [1], seriesId: 9 }),
        );
        expect(assigned.books[0].seriesId).toBe(9);
        expect(assigned.books[1].seriesId).toBe(5);

        const cleared = collectionReducer(
          assigned,
          booksSeriesUpdated({ bookIds: [2], seriesId: null }),
        );
        expect(cleared.books[1].seriesId).toBeNull();
        expect(cleared.books[1].seriesOrder).toBeNull();
      });
    });
  });
});

describe("TagReducer", () => {
  let store: AppStore;

  const tagInitialState = {
    tags: [] as Tag[],
    selectedId: null as number | null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    store = createTestStore();
  });

  // Verify that initial state is set correctly
  it("should handle initial state", () => {
    expect(tagReducer(undefined, { type: "unknown" })).toEqual(tagInitialState);
  });

  // Verify that selected tag ID is set correctly
  it("should handle setSelectedTag", () => {
    const nextState = tagReducer(tagInitialState, setSelectedTag(1));
    expect(nextState.selectedId).toBe(1);
  });

  describe("Tag Thunks", () => {
    // Verify state update on successful tag fetching
    it("fetchTags should update state with fetched tags on success", async () => {
      const mockTags = [createMockTag({ id: 1, name: "T1" })];
      vi.mocked(api.getAllTags).mockResolvedValue(mockTags);

      await store.dispatch(fetchTags());

      const state = store.getState().tag;
      expect(state.tags).toEqual(mockTags);
    });

    // Verify error handling when tag fetching fails
    it("fetchTags should handle generic failure and clear tags", async () => {
      vi.mocked(api.getAllTags).mockRejectedValue(new Error());

      // Pre-fill state to verify clearing
      const preloadedState = {
        tag: { ...tagInitialState, tags: [createMockTag()] },
      };
      store = createTestStore(preloadedState);

      await store.dispatch(fetchTags());

      const state = store.getState().tag;
      expect(state.tags).toEqual([]);
    });

    // Verify CommandError handling when tag fetching fails
    it("fetchTags should handle CommandError", async () => {
      const mockError = new CommandError(ErrorCode.database, "db error");
      vi.mocked(api.getAllTags).mockRejectedValue(mockError);

      await store.dispatch(fetchTags());

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.database },
      ]);
    });

    // Verify state update on successful tag creation
    it("addTag should append the tag without duplicating", async () => {
      const mockTag = createMockTag({ id: 1, name: "New Tag" });
      vi.mocked(api.createTag).mockResolvedValue(mockTag);

      await store.dispatch(addTag({ name: "New Tag", colorCode: "#00ff00" }));
      await store.dispatch(addTag({ name: "New Tag", colorCode: "#00ff00" }));

      const state = store.getState().tag;
      expect(state.tags).toEqual([mockTag]);
    });

    it("updateTag should replace the tag at its place", async () => {
      const tags = [createMockTag({ id: 1, name: "One" }), createMockTag({ id: 2, name: "Two" })];
      store = createTestStore({ tag: { ...tagInitialState, tags, selectedId: 1 } });
      const changed = createMockTag({ id: 1, name: "Uno", colorCode: "#00ff00" });
      vi.mocked(api.updateTag).mockResolvedValue(changed);

      await store.dispatch(updateTag({ id: 1, name: "Uno", colorCode: "#00ff00" }));

      expect(api.updateTag).toHaveBeenCalledWith(1, "Uno", "#00ff00");
      expect(store.getState().tag.tags).toEqual([changed, tags[1]]);
      expect(store.getState().tag.selectedId).toBe(1);
    });

    it("updateTag should report a failure and change nothing", async () => {
      const tags = [createMockTag({ id: 1, name: "One" })];
      store = createTestStore({ tag: { ...tagInitialState, tags } });
      vi.mocked(api.updateTag).mockRejectedValue(new CommandError(ErrorCode.database, "db fail"));

      await store.dispatch(updateTag({ id: 1, name: "Uno", colorCode: "#00ff00" }));

      expect(store.getState().tag.tags).toEqual(tags);
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.database },
      ]);
    });

    // Verify error handling when tag creation fails
    it("addTag should handle generic failure", async () => {
      vi.mocked(api.createTag).mockRejectedValue(new Error());

      await store.dispatch(addTag({ name: "New Tag", colorCode: "#00ff00" }));

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.other },
      ]);
    });

    // Verify CommandError handling when tag creation fails
    it("addTag should handle CommandError", async () => {
      const mockError = new CommandError(ErrorCode.io, "io fail");
      vi.mocked(api.createTag).mockRejectedValue(mockError);

      await store.dispatch(addTag({ name: "New Tag", colorCode: "#00ff00" }));

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.io },
      ]);
    });

    // Verify that selectedId is reset if the selected tag is deleted
    it("removeTag should update selectedId if deleted", async () => {
      const preloadedState = {
        tag: structuredClone({ ...tagInitialState, selectedId: 1 }),
      };

      store = createTestStore(preloadedState);
      vi.mocked(api.deleteTag).mockResolvedValue(null);
      vi.mocked(api.getAllTags).mockResolvedValue([]);

      await store.dispatch(removeTag(1));

      const state = store.getState().tag;
      expect(state.selectedId).toBeNull();
    });

    // Deleting the shown tag changes the shown books, so the selection goes with it
    it("removeTag of the selected tag clears the book selection", async () => {
      store = createTestStore({
        tag: structuredClone({ ...tagInitialState, selectedId: 1 }),
        bookshelfSelection: {
          selectedIds: { 5: true },
          selectedCount: 1,
          anchorBookId: 5,
          shiftRun: null,
        },
      });
      vi.mocked(api.deleteTag).mockResolvedValue(null);
      vi.mocked(api.getAllTags).mockResolvedValue([]);

      await store.dispatch(removeTag(1));

      expect(store.getState().tag.selectedId).toBeNull();
      expect(store.getState().bookshelfSelection.selectedCount).toBe(0);
    });

    it("removeTag of another tag keeps the book selection", async () => {
      store = createTestStore({
        tag: structuredClone({ ...tagInitialState, selectedId: 2 }),
        bookshelfSelection: {
          selectedIds: { 5: true },
          selectedCount: 1,
          anchorBookId: 5,
          shiftRun: null,
        },
      });
      vi.mocked(api.deleteTag).mockResolvedValue(null);

      await store.dispatch(removeTag(1));

      expect(store.getState().tag.selectedId).toBe(2);
      expect(store.getState().bookshelfSelection.selectedCount).toBe(1);
    });

    // Verify that selectedId is maintained if a different tag is deleted
    it("removeTag should not change selectedId if different ID deleted", async () => {
      const preloadedState = {
        tag: structuredClone({ ...tagInitialState, selectedId: 2 }),
      };

      store = createTestStore(preloadedState);
      vi.mocked(api.deleteTag).mockResolvedValue(null);

      await store.dispatch(removeTag(1));

      const state = store.getState().tag;
      expect(state.selectedId).toBe(2);
    });

    // Verify error handling when tag removal fails
    it("removeTag should handle generic failure", async () => {
      vi.mocked(api.deleteTag).mockRejectedValue(new Error());

      await store.dispatch(removeTag(1));

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.other },
      ]);
    });

    // Verify CommandError handling when tag removal fails
    it("removeTag should handle CommandError", async () => {
      const mockError = new CommandError(ErrorCode.database, "db fail");
      vi.mocked(api.deleteTag).mockRejectedValue(mockError);

      await store.dispatch(removeTag(1));

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.database },
      ]);
    });

    it("updateBooksTags should batch save and patch collection books tagIds in place", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.collection.books = [
        createMockBookWithState({ id: 1, tagIds: [] }),
        createMockBookWithState({ id: 2, tagIds: [1] }),
      ];
      store = createTestStore(preloadedState);
      vi.mocked(api.setTagsForBooks).mockResolvedValue(null);

      const updates = [
        { bookId: 1, tagIds: [7] },
        { bookId: 2, tagIds: [3, 7] },
      ];
      const result = await store.dispatch(updateBooksTags(updates));

      expect(updateBooksTags.fulfilled.match(result)).toBe(true);
      expect(api.setTagsForBooks).toHaveBeenCalledTimes(1);
      expect(api.setTagsForBooks).toHaveBeenCalledWith(updates);
      // Patched immediately in Redux before any debounced booksChanged refetch.
      expect(store.getState().collection.books[0].tagIds).toEqual([7]);
      expect(store.getState().collection.books[1].tagIds).toEqual([3, 7]);
    });

    it("updateBooksTags should report a failure", async () => {
      vi.mocked(api.setTagsForBooks).mockRejectedValue(
        new CommandError(ErrorCode.database, "db fail"),
      );

      await store.dispatch(updateBooksTags([{ bookId: 1, tagIds: [7] }]));

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.database },
      ]);
    });
  });
});

describe("SeriesReducer", () => {
  let store: AppStore;

  const seriesInitialState = {
    series: [] as Series[],
    selectedId: null as number | null,
    status: "idle" as const,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    store = createTestStore();
  });

  // Verify that initial state is set correctly
  it("should handle initial state", () => {
    expect(seriesReducer(undefined, { type: "unknown" })).toEqual(seriesInitialState);
  });

  // Verify that selected series ID is set correctly
  it("should handle setSelectedSeriesId", () => {
    const nextState = seriesReducer(seriesInitialState, setSelectedSeriesId(1));
    expect(nextState.selectedId).toBe(1);
  });

  // Verify that choosing a collection, even the one already shown, closes the open series
  it.each([
    [2, 5],
    [5, 5],
    [null, 5],
  ])("setSelectedCollection(%s) from %s should close the open series", (next, current) => {
    const state = createBasePreloadedState();
    state.collection.selectedId = current;
    state.series.selectedId = 10;
    store = createTestStore(state);

    store.dispatch(setSelectedCollection(next));

    expect(store.getState().series.selectedId).toBeNull();
  });

  // Verify that a tag is a filter inside the series, not a new place
  it("setSelectedTag should keep the open series", () => {
    const state = createBasePreloadedState();
    state.series.selectedId = 10;
    store = createTestStore(state);

    store.dispatch(setSelectedTag(3));

    expect(store.getState().series.selectedId).toBe(10);
  });

  // Verify that deleting the selected collection closes the open series along with it
  it("removeCollection of the selected collection should close the open series", async () => {
    const state = createBasePreloadedState();
    state.collection.selectedId = 1;
    state.series.selectedId = 10;
    store = createTestStore(state);
    vi.mocked(api.deleteCollection).mockResolvedValue(null);

    await store.dispatch(removeCollection(1));

    expect(store.getState().collection.selectedId).toBeNull();
    expect(store.getState().series.selectedId).toBeNull();
  });

  // Verify that deleting another collection leaves the open series alone
  it("removeCollection of another collection should keep the open series", async () => {
    const state = createBasePreloadedState();
    state.collection.selectedId = 2;
    state.series.selectedId = 10;
    store = createTestStore(state);
    vi.mocked(api.deleteCollection).mockResolvedValue(null);

    await store.dispatch(removeCollection(1));

    expect(store.getState().collection.selectedId).toBe(2);
    expect(store.getState().series.selectedId).toBe(10);
  });

  describe("Series Thunks", () => {
    it("updateSeriesOrdersThunk should update order", async () => {
      vi.mocked(api.setSeriesOrder).mockResolvedValue(null);

      await store.dispatch(updateSeriesOrdersThunk([1, 2, 3]));

      expect(api.setSeriesOrder).toHaveBeenCalledWith([1, 2, 3]);
    });

    // The backend's books-changed event refreshes the bookshelf; a second fetch is waste
    it("updateSeriesOrdersThunk leaves the refetch to the books-changed event", async () => {
      vi.mocked(api.setSeriesOrder).mockResolvedValue(null);

      await store.dispatch(updateSeriesOrdersThunk([1, 2, 3]));

      expect(api.getAllBooksWithState).not.toHaveBeenCalled();
      expect(api.getBooksByCollection).not.toHaveBeenCalled();
    });

    it("updateSeriesOrdersThunk should handle generic failure", async () => {
      vi.mocked(api.setSeriesOrder).mockRejectedValue(new Error());

      const result = await store.dispatch(updateSeriesOrdersThunk([1, 2, 3]));
      expect(result.payload).toMatchObject({ code: ErrorCode.other });
    });

    it("reports a failed series reorder", async () => {
      vi.mocked(api.setSeriesOrder).mockRejectedValue(
        new CommandError(ErrorCode.database, "locked"),
      );

      await store.dispatch(updateSeriesOrdersThunk([1, 2]));

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.database },
      ]);
    });

    it("addSeries should create the series and append it without calling getAllSeries", async () => {
      const created: Series = { id: 3, name: "New", createdAt: "2026-03-01T15:30:00Z" };
      vi.mocked(api.createSeries).mockResolvedValue(created);

      const result = await store.dispatch(addSeries("New"));

      expect(api.createSeries).toHaveBeenCalledWith("New");
      expect(api.getAllSeries).not.toHaveBeenCalled();
      expect(result.payload).toEqual(created);
      expect(store.getState().series.series).toEqual([created]);
    });

    it("addSeries should report a failure without touching status", async () => {
      vi.mocked(api.createSeries).mockRejectedValue(
        new CommandError(ErrorCode.database, "db fail"),
      );

      await store.dispatch(addSeries("New"));

      const state = store.getState().series;
      expect(state.status).toBe("idle");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.database },
      ]);
      expect(api.getAllSeries).not.toHaveBeenCalled();
    });

    it("renameSeries should replace the series at its place", async () => {
      const series = [
        createMockSeries({ id: 1, name: "One" }),
        createMockSeries({ id: 2, name: "Two" }),
      ];
      const base = createBasePreloadedState().series;
      store = createTestStore({ series: { ...base, series, selectedId: 1 } });
      const renamed = createMockSeries({ id: 1, name: "Uno" });
      vi.mocked(api.renameSeries).mockResolvedValue(renamed);

      await store.dispatch(renameSeries({ id: 1, name: "Uno" }));

      expect(api.renameSeries).toHaveBeenCalledWith(1, "Uno");
      expect(store.getState().series.series).toEqual([renamed, series[1]]);
      expect(store.getState().series.selectedId).toBe(1);
    });

    it("renameSeries should report a failure and change nothing", async () => {
      const series = [createMockSeries({ id: 1, name: "One" })];
      const base = createBasePreloadedState().series;
      store = createTestStore({ series: { ...base, series } });
      vi.mocked(api.renameSeries).mockRejectedValue(
        new CommandError(ErrorCode.database, "db fail"),
      );

      await store.dispatch(renameSeries({ id: 1, name: "Uno" }));

      expect(store.getState().series.series).toEqual(series);
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.database },
      ]);
    });

    it("removeSeries should delete the series", async () => {
      vi.mocked(api.deleteSeries).mockResolvedValue(null);

      const result = await store.dispatch(removeSeries(5));

      expect(removeSeries.fulfilled.match(result)).toBe(true);
      expect(api.deleteSeries).toHaveBeenCalledWith(5);
    });

    it("removeSeries should report a failure without touching status", async () => {
      vi.mocked(api.deleteSeries).mockRejectedValue(new Error());

      await store.dispatch(removeSeries(5));

      const state = store.getState().series;
      expect(state.status).toBe("idle");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.other },
      ]);
    });

    it("updateBooksSeries should batch assign and patch collection books in place", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.collection.books = [
        createMockBookWithState({ id: 1, seriesId: 5, seriesOrder: 1 }),
        createMockBookWithState({ id: 2, seriesId: 5, seriesOrder: 2 }),
      ];
      store = createTestStore(preloadedState);
      vi.mocked(api.setSeriesForBooks).mockResolvedValue(null);

      const result = await store.dispatch(updateBooksSeries({ bookIds: [1, 2], seriesId: null }));

      expect(updateBooksSeries.fulfilled.match(result)).toBe(true);
      expect(api.setSeriesForBooks).toHaveBeenCalledTimes(1);
      expect(api.setSeriesForBooks).toHaveBeenCalledWith([1, 2], null);
      // Patched immediately in Redux before any debounced booksChanged refetch.
      expect(store.getState().collection.books[0].seriesId).toBeNull();
      expect(store.getState().collection.books[0].seriesOrder).toBeNull();
      expect(store.getState().collection.books[1].seriesId).toBeNull();
      expect(store.getState().collection.books[1].seriesOrder).toBeNull();
    });

    it("updateBooksSeries should report a failure without touching status", async () => {
      vi.mocked(api.setSeriesForBooks).mockRejectedValue(
        new CommandError(ErrorCode.database, "db fail"),
      );

      await store.dispatch(updateBooksSeries({ bookIds: [1], seriesId: 2 }));

      const state = store.getState().series;
      expect(state.status).toBe("idle");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.database },
      ]);
    });

    // Verify state update on successful series fetching
    it("fetchSeries should update state with fetched series on success", async () => {
      const mockSeries: Series[] = [{ id: 1, name: "Series 1", createdAt: "2026-03-01T15:30:00Z" }];
      vi.mocked(api.getAllSeries).mockResolvedValue(mockSeries);

      await store.dispatch(fetchSeries());

      const state = store.getState().series;
      expect(state.status).toBe("succeeded");
      expect(state.series).toEqual(mockSeries);
    });

    // Verify error handling when series fetching fails
    it("fetchSeries should handle generic failure and clear series", async () => {
      vi.mocked(api.getAllSeries).mockRejectedValue(new Error());

      // Pre-fill state to verify clearing
      const preloadedState = {
        series: {
          ...seriesInitialState,
          series: [{ id: 1, name: "S1", createdAt: "" }],
        },
      };
      store = createTestStore(preloadedState);

      await store.dispatch(fetchSeries());

      const state = store.getState().series;
      expect(state.status).toBe("failed");
      expect(state.series).toEqual([]);
    });

    // Verify CommandError handling when series fetching fails
    it("fetchSeries should handle CommandError", async () => {
      const mockError = new CommandError(ErrorCode.database, "db fail");
      vi.mocked(api.getAllSeries).mockRejectedValue(mockError);

      await store.dispatch(fetchSeries());

      const state = store.getState().series;
      expect(state.status).toBe("failed");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.database },
      ]);
    });
  });
});
