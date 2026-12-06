import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  createMockBookshelfActions,
  createMockCollection,
  createMockTag,
} from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfToolbar from "./BookshelfToolbar";
import MenuList from "./MenuList";

// What the left pane and the top bar register for F6 and Ctrl+F, with the real provider.

const leftPaneState = (selectedCollectionId: number | null) => {
  const state = createBasePreloadedState();
  state.view.activeView = "bookshelf";
  state.collection = {
    ...state.collection,
    collections: [createMockCollection({ id: 1, name: "Comics" })],
    selectedId: selectedCollectionId,
  };
  state.tag = { ...state.tag, tags: [createMockTag({ id: 2, name: "Favourite" })], selectedId: 2 };
  return state;
};

const renderLeftPane = (selectedCollectionId: number | null) =>
  renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <MenuList onClickAddCollection={vi.fn()} onClickAddBookTag={vi.fn()} />
    </BookshelfKeyboardProvider>,
    { preloadedState: leftPaneState(selectedCollectionId) },
  );

describe("bookshelf areas", () => {
  it("F6 goes to the selected collection, not the selected tag", () => {
    renderLeftPane(1);
    fireEvent.keyDown(document.body, { key: "F6" });
    expect(document.activeElement).toHaveTextContent("Comics");
  });

  it("F6 goes to All Books when the selected collection is not listed", () => {
    renderLeftPane(99);
    fireEvent.keyDown(document.body, { key: "F6" });
    expect(document.activeElement).toHaveTextContent("All Books");
  });

  it("Ctrl+F focuses the search box and selects its text", () => {
    mockSettingsCommands();
    const state = createBasePreloadedState();
    state.view.activeView = "bookshelf";
    state.collection.searchText = "abc";
    renderWithProviders(
      <BookshelfKeyboardProvider isActive>
        <BookshelfActionsContext.Provider value={createMockBookshelfActions()}>
          <BookshelfToolbar />
        </BookshelfActionsContext.Provider>
      </BookshelfKeyboardProvider>,
      { preloadedState: state },
    );

    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });

    const search = screen.getByRole("searchbox", { name: "Search books" }) as HTMLInputElement;
    expect(document.activeElement).toBe(search);
    expect([search.selectionStart, search.selectionEnd]).toEqual([0, 3]);
  });
});
