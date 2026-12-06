import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import i18n from "../../../i18n/config";
import type { RootState } from "../../../store/store";
import { createMockBookWithState, createMockSeries, createMockTag } from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import BookGrid from "./BookGrid";

// Organizing books with the real provider, top bar, dialogs, menus and store.

vi.mock("../../../hooks/useElementSize");
vi.mock("../../../utils/WindowOpener", () => ({ openSettingsWindow: vi.fn() }));
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: () => {} }));

// Names sort A..F; C (id 9) and E (id 1) are in series 50 ("S").
const books = [6, 2, 9, 4, 1, 7].map((id, i) =>
  createMockBookWithState({
    id,
    displayName: String.fromCharCode(65 + i),
    filePath: `/books/${id}.zip`,
    seriesId: id === 9 || id === 1 ? 50 : null,
    tagIds: [],
  }),
);

const renderShelf = (adjust: (state: RootState) => void = () => {}) => {
  mockSettingsCommands();
  const state = createBasePreloadedState();
  state.view = { ...state.view, activeView: "bookshelf" };
  state.collection = {
    ...state.collection,
    books,
    status: "succeeded",
    booksCollection: { id: null },
  };
  state.series = {
    ...state.series,
    series: [createMockSeries({ id: 50, name: "S" })],
    status: "succeeded",
  };
  state.tag = { ...state.tag, tags: [createMockTag({ id: 2, name: "Fav" })] };
  state.settings = {
    ...state.settings,
    bookshelf: { ...state.settings.bookshelf, sortOrder: "name_asc" },
  };
  adjust(state);
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <BookGrid />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return {
    ...utils,
    user: userEvent.setup(),
    grid: () => screen.getByTestId("book-grid-container"),
  };
};

const selectedCount = (store: { getState: () => RootState }) =>
  store.getState().bookshelfSelection.selectedCount;

describe("BookGrid organize: dialog outcomes", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("Cancel keeps the selection; a confirmed action on the selection clears it", async () => {
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true });
    expect(selectedCount(store)).toBe(2);

    const removeLabel = i18n.t("bookshelf.remove-book", { count: 2 });
    await user.click(screen.getByRole("button", { name: removeLabel }));
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.cancel-button") }),
    );
    expect(selectedCount(store)).toBe(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: removeLabel }));
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.delete-button") }),
    );
    await waitFor(() => expect(selectedCount(store)).toBe(0));
  });

  it("an action on one book outside the selection keeps the selection", async () => {
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.contextMenu(screen.getByAltText("B"));
    await user.click(screen.getByRole("menuitem", { name: i18n.t("bookshelf.tag.set-tags") }));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 6: true });
  });

  it("a confirmed action from a right-click on the only selected book clears it", async () => {
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.contextMenu(screen.getByAltText("A"));
    await user.click(screen.getByRole("menuitem", { name: i18n.t("bookshelf.tag.set-tags") }));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => expect(selectedCount(store)).toBe(0));
  });
});
