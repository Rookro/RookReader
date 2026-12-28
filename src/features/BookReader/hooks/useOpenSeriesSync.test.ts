import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import type { BookWithState } from "../../../domain/entities";
import { createMockBookWithState } from "../../../test/factories";
import {
  createBasePreloadedState,
  createTestStore,
  createTestWrapper,
  deferred,
} from "../../../test/utils";
import { openBook } from "../slice";
import { useOpenSeriesSync } from "./useOpenSeriesSync";

type Opened = Awaited<ReturnType<typeof api.openBook>>;

const opened = (book: BookWithState): Opened => ({
  entries: ["1.jpg"],
  isDirectory: false,
  isNovel: false,
  hasPreviews: false,
  book,
  recordError: null,
  historyEpoch: 0,
});

describe("useOpenSeriesSync", () => {
  const volume = (id: number, seriesId: number | null) =>
    createMockBookWithState({ id, filePath: `/${id}.zip`, seriesId });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setup = () => {
    const state = createBasePreloadedState();
    state.reader = {
      ...state.reader,
      history: ["/1.zip"],
      originHistory: [null],
      historyIndex: 0,
      book: volume(1, 3),
    };
    vi.mocked(api.getBooksBySeries).mockResolvedValue([volume(1, 3), volume(2, 3)]);
    const store = createTestStore(state);
    renderHook(() => useOpenSeriesSync(), { wrapper: createTestWrapper({ store }) });
    const open = (path: string) => store.dispatch(openBook({ path, origin: null }));
    return { store, open };
  };

  it("reads the series of the open book once, also when its next volume opens", async () => {
    const { store, open } = setup();
    await waitFor(() => expect(store.getState().openSeries.books).toHaveLength(2));

    const load = deferred<Opened>();
    vi.mocked(api.openBook).mockReturnValue(load.promise);
    let opening: Promise<unknown> = Promise.resolve();
    act(() => {
      opening = open("/2.zip");
    });
    expect(store.getState().reader.isLoading).toBe(true);
    await act(async () => {
      load.resolve(opened(volume(2, 3)));
      await opening;
    });

    expect(vi.mocked(api.getBooksBySeries).mock.calls).toEqual([[3]]);
  });

  it("forgets the list once a book without a series is open", async () => {
    const { store, open } = setup();
    await waitFor(() => expect(store.getState().openSeries.seriesId).toBe(3));

    vi.mocked(api.openBook).mockResolvedValue(opened(volume(9, null)));
    await act(async () => {
      await open("/9.zip");
    });

    expect(store.getState().openSeries).toMatchObject({ seriesId: null, books: [] });
  });
});
