import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import {
  createBasePreloadedState,
  createTestStore,
  type RootState,
  renderWithProviders,
} from "../../../test/utils";
import { type AdjacentBookNotice, noticePushed } from "../adjacentBook/adjacentBookSlice";
import AdjacentBookHost from "./AdjacentBookHost";

const { showNotification } = vi.hoisted(() => ({ showNotification: vi.fn() }));

vi.mock("../../../components/ui/Notification/NotificationContext", async (importActual) => ({
  ...(await importActual<
    typeof import("../../../components/ui/Notification/NotificationContext")
  >()),
  useNotification: () => ({ showNotification }),
}));

const stateWith = (adjacentBook: Partial<RootState["adjacentBook"]>): RootState => {
  const state = createBasePreloadedState();
  state.settings.reader.autoOpenAdjacentBook = "ask";
  state.reader.history = ["/dir/book1.zip"];
  state.reader.historyIndex = 0;
  state.reader.origin = { kind: "fileNavigator" };
  state.adjacentBook = { ...state.adjacentBook, lastId: 10, ...adjacentBook };
  return state;
};

const twoNotices: AdjacentBookNotice[] = [
  { id: 1, kind: "opening", title: "Book 2", direction: "next", fromSeries: true },
  { id: 2, kind: "none", direction: "previous" },
];

describe("AdjacentBookHost", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows each notice once and removes it", async () => {
    const { store } = renderWithProviders(<AdjacentBookHost />, {
      preloadedState: stateWith({ notices: twoNotices }),
    });

    await waitFor(() => expect(store.getState().adjacentBook.notices).toEqual([]));
    expect(showNotification.mock.calls).toEqual([
      ["Next volume in the series\nBook 2", "info"],
      ["No previous book found.", "info"],
    ]);
  });

  it("shows the error notice as an error", async () => {
    renderWithProviders(<AdjacentBookHost />, {
      preloadedState: stateWith({ notices: [{ id: 1, kind: "error" }] }),
    });

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith("Failed to open the adjacent book.", "error"),
    );
  });

  it("shows a notice pushed after the first ones", async () => {
    const { store } = renderWithProviders(<AdjacentBookHost />, {
      preloadedState: stateWith({ notices: [twoNotices[0]] }),
    });
    await waitFor(() => expect(showNotification).toHaveBeenCalledTimes(1));

    act(() => {
      store.dispatch(noticePushed({ kind: "seriesBoundary", direction: "next" }));
    });

    await waitFor(() => expect(store.getState().adjacentBook.notices).toEqual([]));
    expect(showNotification).toHaveBeenCalledTimes(2);
    expect(showNotification).toHaveBeenLastCalledWith(
      "This is the last volume of the series.",
      "info",
    );
  });

  it("keeps a notice pushed while the earlier ones are being shown", async () => {
    const store = createTestStore(stateWith({ notices: [twoNotices[0]] }));
    showNotification.mockImplementationOnce(() => {
      store.dispatch(noticePushed({ kind: "none", direction: "next" }));
    });
    renderWithProviders(<AdjacentBookHost />, { store });

    await waitFor(() => expect(store.getState().adjacentBook.notices).toEqual([]));
    expect(showNotification).toHaveBeenCalledTimes(2);
    expect(showNotification).toHaveBeenLastCalledWith("No next book found.", "info");
  });

  it("shows each notice once under StrictMode", async () => {
    const { store } = renderWithProviders(
      <StrictMode>
        <AdjacentBookHost />
      </StrictMode>,
      { preloadedState: stateWith({ notices: twoNotices }) },
    );

    await waitFor(() => expect(store.getState().adjacentBook.notices).toEqual([]));
    expect(showNotification).toHaveBeenCalledTimes(2);
  });

  it("offers the book in the dialog and opens it on Open", async () => {
    const pendingConfirm = {
      book: { filePath: "/dir/book2.zip", displayName: "Book 2" },
      direction: "next" as const,
      fromSeries: false,
    };
    const { store } = renderWithProviders(<AdjacentBookHost />, {
      preloadedState: stateWith({ pendingConfirm }),
    });

    expect(await screen.findByRole("dialog", { name: "Open next book" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(store.getState().adjacentBook.pendingConfirm).toBeNull();
    await waitFor(() => expect(api.openBook).toHaveBeenCalledWith("/dir/book2.zip"));
  });

  it("closes the dialog without opening on Cancel", async () => {
    const pendingConfirm = {
      book: { filePath: "/dir/book2.zip", displayName: "Book 2" },
      direction: "next" as const,
      fromSeries: false,
    };
    const { store } = renderWithProviders(<AdjacentBookHost />, {
      preloadedState: stateWith({ pendingConfirm }),
    });

    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(store.getState().adjacentBook.pendingConfirm).toBeNull();
    expect(api.openBook).not.toHaveBeenCalled();
  });
});
