import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockCollection, createMockTag } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setActiveView } from "../../MainView/slice";
import { addBooksToBookshelf, fetchCollections, removeCollection } from "../slice";
import { removeTag, setSelectedTag } from "../tagSlice";
import MenuList from "./MenuList";

vi.mock("../slice", async () => {
  const actual = await vi.importActual("../slice");
  return {
    ...actual,
    removeCollection: vi.fn((id) => ({ type: "removeCollection", payload: id })),
  };
});

vi.mock("../tagSlice", async () => {
  const actual = await vi.importActual("../tagSlice");
  return {
    ...actual,
    setSelectedTag: Object.assign(
      vi.fn((id) => ({ type: "setSelectedTag", payload: id })),
      { type: "setSelectedTag" },
    ),
    removeTag: vi.fn((id) => ({ type: "removeTag", payload: id })),
  };
});

vi.mock("../../MainView/slice", async () => {
  const actual = await vi.importActual("../../MainView/slice");
  return {
    ...actual,
    setActiveView: Object.assign(
      vi.fn((view, byKeyboard = false) => ({
        type: "setActiveView",
        payload: view,
        meta: { byKeyboard },
      })),
      { type: "setActiveView" },
    ),
  };
});

describe("MenuList", () => {
  const user = userEvent.setup();

  const mockCollections = [{ id: 1, name: "Bookshelf 1", iconId: "folder", createdAt: "" }];
  const mockTags = [{ id: 10, name: "Tag 1", colorCode: "#ff0000" }];

  const preloadedState = createBasePreloadedState();
  preloadedState.collection.collections = mockCollections;
  preloadedState.tag.tags = mockTags;

  const defaultProps = {
    onClickAddCollection: vi.fn(),
    onClickAddBookTag: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Verify that "All Books", collection list, and tag list are displayed correctly
  it("should render all books, collections and tags", () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    expect(screen.getByText("All Books")).toBeInTheDocument();
    expect(screen.getByText("Bookshelf 1")).toBeInTheDocument();
    expect(screen.getByText("Tag 1")).toBeInTheDocument();
  });

  // Verify that clicking a collection selects it
  it("should select the collection when it is clicked", async () => {
    const { store } = renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    await user.click(screen.getByText("Bookshelf 1"));
    expect(store.getState().collection.selectedId).toBe(1);
  });

  it("should show fallback icon for unknown iconId", () => {
    const stateWithUnknownIcon = createBasePreloadedState();
    stateWithUnknownIcon.collection.collections = [
      { id: 2, name: "Unknown Icon", iconId: "non-existent", createdAt: "" },
    ];
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState: stateWithUnknownIcon });
    expect(screen.getByTestId("FolderOutlinedIcon")).toBeInTheDocument();
  });

  // Verify that setSelectedTag action is called correctly when a tag is clicked
  it("should call setSelectedTag when a tag is clicked", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    await user.click(screen.getByText("Tag 1"));
    expect(setSelectedTag).toHaveBeenCalledWith(10);
  });

  it("should deselect tag when the same tag is clicked", async () => {
    const stateWithTagSelected = createBasePreloadedState();
    stateWithTagSelected.collection.collections = mockCollections;
    stateWithTagSelected.tag.tags = mockTags;
    stateWithTagSelected.tag.selectedId = 10;

    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState: stateWithTagSelected });
    await user.click(screen.getByText("Tag 1"));
    expect(setSelectedTag).toHaveBeenCalledWith(null);
  });

  // Verify that setActiveView action is called correctly when return to reader is clicked
  it("should call setActiveView when return to reader is clicked", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const backButton = screen.getByRole("button", { name: "Return to reader" });
    await user.click(backButton);
    expect(setActiveView).toHaveBeenCalledWith("reader", false);
  });

  it("names the return button without the key and announces L as its shortcut", () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const backButton = screen.getByRole("button", { name: "Return to reader" });
    expect(backButton).toHaveAttribute("aria-keyshortcuts", "L");
    expect(backButton).toHaveAttribute("data-testid", "return-to-reader");
  });

  it("return-to-reader in MenuList follows toggleReaderBookshelf", async () => {
    const bound = structuredClone(preloadedState);
    bound.settings.shortcuts.global = { toggleReaderBookshelf: ["K"] };
    const first = renderWithProviders(<MenuList {...defaultProps} />, { preloadedState: bound });
    const button = screen.getByRole("button", { name: "Return to reader" });
    expect(button).toHaveAttribute("aria-keyshortcuts", "K");
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Return to reader (K)");
    first.unmount();

    const unbound = structuredClone(preloadedState);
    unbound.settings.shortcuts.global = { toggleReaderBookshelf: [] };
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState: unbound });
    const unboundButton = screen.getByRole("button", { name: "Return to reader" });
    expect(unboundButton).not.toHaveAttribute("aria-keyshortcuts");
    await user.hover(unboundButton);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/^Return to reader$/);
  });

  it("names the + buttons after what they create", () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    expect(screen.getByRole("button", { name: "New collection" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New tag" })).toBeInTheDocument();
  });

  // Verify that context menu is shown for collection and delete operation is handled correctly
  it("should show context menu and handle delete for collection", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const collectionItem = screen.getByText("Bookshelf 1");

    // Right click to show context menu
    await user.pointer({ keys: "[MouseRight]", target: collectionItem });

    const deleteButton = screen.getByText("Delete");
    expect(deleteButton).toBeInTheDocument();

    await user.click(deleteButton);
    expect(screen.getByText("Delete this collection?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(removeCollection).toHaveBeenCalledWith(1);
  });

  // Verify that context menu is shown for tag and delete operation is handled correctly
  it("should show context menu and handle delete for tag", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const tagItem = screen.getByText("Tag 1");

    await user.pointer({ keys: "[MouseRight]", target: tagItem });

    await user.click(screen.getByText("Delete"));
    expect(screen.getByText("Delete this tag?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(removeTag).toHaveBeenCalledWith(10);
  });

  it("should not delete a collection until the confirmation is accepted", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Bookshelf 1") });
    await user.click(screen.getByText("Delete"));

    expect(removeCollection).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(removeCollection).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByText("Delete this collection?")).not.toBeInTheDocument(),
    );
  });

  describe("editing", () => {
    const openEdit = async (name: string) => {
      await user.pointer({ keys: "[MouseRight]", target: screen.getByText(name) });
      const items = screen.getAllByRole("menuitem");
      expect(items.map((item) => item.textContent)).toEqual(["Edit", "Delete"]);
      await user.click(items[0]);
    };

    it("changes a collection from its menu, trying again after a failure", async () => {
      vi.mocked(api.updateCollection)
        .mockRejectedValueOnce(new Error("Save failed"))
        .mockResolvedValueOnce(createMockCollection({ id: 1, name: "Renamed" }));
      renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });

      await openEdit("Bookshelf 1");
      const dialog = screen.getByRole("dialog", { name: "Edit Collection" });
      const field = within(dialog).getByRole("textbox", { name: "Collection name" });
      expect(field).toHaveValue("Bookshelf 1");
      expect(within(dialog).getByRole("radio", { name: "Folder" })).toBeChecked();
      await user.clear(field);
      await user.type(field, "Renamed{Enter}");
      expect(api.updateCollection).toHaveBeenCalledExactlyOnceWith(1, "Renamed", "folder");
      expect(field).toHaveValue("Renamed");
      expect(dialog).toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      expect(screen.getByRole("option", { name: "Renamed" })).toBeInTheDocument();
      expect(screen.queryByText("Bookshelf 1")).not.toBeInTheDocument();
    });

    it("changes a tag from its menu", async () => {
      vi.mocked(api.updateTag).mockResolvedValue(createMockTag({ id: 10, name: "Renamed" }));
      renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });

      await openEdit("Tag 1");
      const dialog = screen.getByRole("dialog", { name: "Edit Tag" });
      const field = within(dialog).getByRole("textbox", { name: "Tag name" });
      await user.clear(field);
      await user.type(field, "Renamed{Enter}");

      expect(api.updateTag).toHaveBeenCalledExactlyOnceWith(10, "Renamed", "#ff0000");
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      expect(screen.getByRole("option", { name: "Renamed" })).toBeInTheDocument();
    });

    // The dialog without an item would create a new collection.
    it("opens nothing for a collection that went away while its menu was open", async () => {
      const { store } = renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
      await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Bookshelf 1") });
      act(() => {
        store.dispatch(fetchCollections.fulfilled([], "r1"));
      });
      await user.click(screen.getByRole("menuitem", { name: "Edit" }));
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("should close context menu on backdrop click", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const collectionItem = screen.getByText("Bookshelf 1");

    await user.pointer({ keys: "[MouseRight]", target: collectionItem });
    expect(screen.getByText("Delete")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByText("Delete")).not.toBeInTheDocument();
    });
  });

  it("should handle context menu on the context menu itself", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const collectionItem = screen.getByText("Bookshelf 1");

    await user.pointer({ keys: "[MouseRight]", target: collectionItem });
    const menu = screen.getByRole("menu");

    // Right click on the menu should close it
    await user.pointer({ keys: "[MouseRight]", target: menu });

    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  it("should call onClickAddCollection when add button is clicked", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const addButtons = screen.getAllByTestId("AddIcon");
    await user.click(addButtons[0]);
    expect(defaultProps.onClickAddCollection).toHaveBeenCalled();
  });

  it("should call onClickAddBookTag when add button is clicked", async () => {
    renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
    const addButtons = screen.getAllByTestId("AddIcon");
    await user.click(addButtons[1]);
    expect(defaultProps.onClickAddBookTag).toHaveBeenCalled();
  });

  it("shows the progress of an addition below both lists", () => {
    vi.useFakeTimers();
    try {
      const { store } = renderWithProviders(<MenuList {...defaultProps} />, { preloadedState });
      act(() => {
        store.dispatch(
          addBooksToBookshelf.pending("a", {
            collectionId: null,
            seriesId: null,
            paths: ["/a.zip"],
          }),
        );
      });
      act(() => vi.advanceTimersByTime(500));

      const bar = screen.getByRole("progressbar", { name: "Adding books" });
      const tags = screen.getByText("Tag 1");
      expect(tags.compareDocumentPosition(bar)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    } finally {
      vi.useRealTimers();
    }
  });
});
