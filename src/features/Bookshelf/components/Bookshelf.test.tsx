import { error } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type JSX, type ReactNode, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import type { BookWithState } from "../../../domain/entities";
import { ViewShownContext } from "../../../hooks/useViewShown";
import {
  createMockBookWithState,
  createMockCollection,
  createMockTag,
} from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import * as ReadReducer from "../../BookReader/slice";
import * as ViewReducer from "../../MainView/slice";
import Bookshelf from "./Bookshelf";

/** The bookshelf in a view that is shown or hidden, as `MainView` renders it. */
const inView = (shown: boolean) => (
  <ViewShownContext value={shown}>
    <Bookshelf />
  </ViewShownContext>
);

// Allotment as the shared mock has it, but with its latest `onChange` reachable, so a test can
// lay the panes out again the way Allotment does when it is shown.
const allotment = vi.hoisted(() => ({ onChange: null as null | ((sizes: number[]) => void) }));
vi.mock("allotment", () => {
  const Allotment = ({
    children,
    onChange,
    defaultSizes,
  }: {
    children: ReactNode;
    onChange?: (sizes: number[]) => void;
    defaultSizes?: number[];
  }) => {
    allotment.onChange = onChange ?? null;
    useEffect(() => {
      onChange?.(defaultSizes ?? [100, 900]);
    }, [onChange, defaultSizes]);
    return <div data-testid="allotment">{children}</div>;
  };
  const Pane = ({ children }: { children: ReactNode }) => (
    <div data-testid="allotment-pane">{children}</div>
  );
  return { Allotment: Object.assign(Allotment, { Pane }) };
});

// Mock sub-components
vi.mock("./BookGrid", () => {
  const BookGrid = ({
    onBookSelect,
    isLayoutReady,
  }: {
    onBookSelect: (book: BookWithState) => void;
    isLayoutReady?: boolean;
  }) => (
    <div data-testid="book-grid" data-layout-ready={String(isLayoutReady)}>
      <button
        type="button"
        data-testid="select-book-btn"
        onClick={() =>
          onBookSelect(createMockBookWithState({ id: 123, filePath: "/test/book.zip" }))
        }
      >
        Select Book
      </button>
    </div>
  );
  BookGrid.displayName = "BookGrid";
  return { default: BookGrid };
});

vi.mock("./MenuList", () => {
  const MenuList = ({
    onClickAddCollection,
    onClickAddBookTag,
  }: {
    onClickAddCollection: () => void;
    onClickAddBookTag: () => void;
  }): JSX.Element => (
    <div data-testid="menu-list">
      <button type="button" data-testid="add-shelf-btn" onClick={onClickAddCollection}>
        Add Shelf
      </button>
      <button type="button" data-testid="add-tag-btn" onClick={onClickAddBookTag}>
        Add Tag
      </button>
    </div>
  );
  MenuList.displayName = "MenuList";
  return { default: MenuList };
});

vi.mock("./Dialog/CollectionDialog", () => {
  const CollectionDialog = ({
    open,
    onSave,
    onClose,
  }: {
    open: boolean;
    onSave: (name: string, iconId: string) => Promise<boolean>;
    onClose: () => void;
  }): JSX.Element | null =>
    open ? (
      <div data-testid="create-collection-dialog">
        <button
          type="button"
          data-testid="confirm-create-shelf"
          onClick={async () => {
            if (await onSave("New Shelf", "icon-1")) onClose();
          }}
        >
          Confirm
        </button>
      </div>
    ) : null;
  CollectionDialog.displayName = "CollectionDialog";
  return { CollectionDialog };
});

vi.mock("./Dialog/BookTagDialog", () => {
  const BookTagDialog = ({
    open,
    onSave,
    onClose,
  }: {
    open: boolean;
    onSave: (name: string, colorCode: string) => Promise<boolean>;
    onClose: () => void;
  }): JSX.Element | null =>
    open ? (
      <div data-testid="create-book-tag-dialog">
        <button
          type="button"
          data-testid="confirm-create-tag"
          onClick={async () => {
            if (await onSave("New Tag", "#ff0000")) onClose();
          }}
        >
          Confirm
        </button>
      </div>
    ) : null;
  BookTagDialog.displayName = "BookTagDialog";
  return { default: BookTagDialog };
});

// Mock hooks
vi.mock("../hooks/useBookshelves", () => ({ useBookshelves: vi.fn() }));
vi.mock("../hooks/useBookTags", () => ({ useBookTags: vi.fn() }));

// Mock actions
vi.mock("../slice", async () => {
  const actual = await vi.importActual("../slice");
  return {
    ...actual,
    setGridSize: vi.fn((payload: number) => ({ type: "collection/setGridSize", payload })),
    setSortOrder: vi.fn((payload: string) => ({ type: "collection/setSortOrder", payload })),
  };
});

vi.mock("../../BookReader/slice", async () => {
  const actual = await vi.importActual("../../BookReader/slice");
  return {
    ...actual,
    openBook: vi.fn((payload: unknown) => ({ type: "reader/openBook", payload })),
  };
});

vi.mock("../../MainView/slice", async () => {
  const actual = await vi.importActual("../../MainView/slice");
  return {
    ...actual,
    // `type` too: slices register the action creator in their extraReducers.
    setActiveView: Object.assign(
      vi.fn((payload: string, byKeyboard = false) => ({
        type: "view/setActiveView",
        payload,
        meta: { byKeyboard },
      })),
      { type: "view/setActiveView" },
    ),
  };
});

vi.mock("../../reducers/SettingsReducer", async () => {
  const actual = await vi.importActual("../../reducers/SettingsReducer");
  return {
    ...actual,
    updateSettings: vi.fn((payload: { key: string; value: unknown }) => ({
      type: "settings/updateSettings",
      payload,
    })),
  };
});

describe("Bookshelf", () => {
  const user = userEvent.setup();

  const defaultPreloadedState = createBasePreloadedState();
  defaultPreloadedState.view.activeView = "bookshelf";
  defaultPreloadedState.settings.bookshelf.sortOrder = "date_desc";
  defaultPreloadedState.settings.bookshelf.gridSize = 2;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("should render main components", () => {
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    expect(screen.getByTestId("menu-list")).toBeInTheDocument();
    expect(screen.getByTestId("book-grid")).toBeInTheDocument();
  });

  it("creates a collection from its dialog, which closes once it is saved", async () => {
    vi.mocked(api.createCollection)
      .mockRejectedValueOnce(new Error("Duplicate"))
      .mockResolvedValueOnce(createMockCollection({ id: 4, name: "New Shelf" }));
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    await user.click(screen.getByTestId("add-shelf-btn"));
    await user.click(screen.getByTestId("confirm-create-shelf"));
    expect(api.createCollection).toHaveBeenCalledWith("New Shelf", "icon-1");
    expect(screen.getByTestId("create-collection-dialog")).toBeInTheDocument();

    await user.click(screen.getByTestId("confirm-create-shelf"));
    await waitFor(() =>
      expect(screen.queryByTestId("create-collection-dialog")).not.toBeInTheDocument(),
    );
  });

  it("creates a tag from its dialog, which closes once it is saved", async () => {
    vi.mocked(api.createTag)
      .mockRejectedValueOnce(new Error("Duplicate"))
      .mockResolvedValueOnce(createMockTag({ id: 4, name: "New Tag" }));
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    await user.click(screen.getByTestId("add-tag-btn"));
    await user.click(screen.getByTestId("confirm-create-tag"));
    expect(api.createTag).toHaveBeenCalledWith("New Tag", "#ff0000");
    expect(screen.getByTestId("create-book-tag-dialog")).toBeInTheDocument();

    await user.click(screen.getByTestId("confirm-create-tag"));
    await waitFor(() =>
      expect(screen.queryByTestId("create-book-tag-dialog")).not.toBeInTheDocument(),
    );
  });

  it("should handle book selection", async () => {
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    await user.click(screen.getByTestId("select-book-btn"));

    expect(ReadReducer.openBook).toHaveBeenCalledWith({
      path: "/test/book.zip",
      origin: { kind: "bookshelf", collectionId: null },
    });
    expect(ViewReducer.setActiveView).toHaveBeenCalledWith("reader");
  });

  it("pressing L returns to the reader with byKeyboard", () => {
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    fireEvent.keyDown(document.body, { key: "l" });

    expect(ViewReducer.setActiveView).toHaveBeenCalledWith("reader", true);
  });

  it("no listener is attached while the bookshelf is hidden", () => {
    renderWithProviders(inView(false), { preloadedState: defaultPreloadedState });

    fireEvent.keyDown(document.body, { key: "l" });

    expect(ViewReducer.setActiveView).not.toHaveBeenCalled();
  });

  it("should save pane sizes to localStorage on change", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    await waitFor(
      () => {
        expect(setItemSpy).toHaveBeenCalledWith(
          "bookshelf-left-pane-sizes",
          JSON.stringify([100, 900]),
        );
      },
      { timeout: 2000 },
    );
  });

  it("should load pane sizes from localStorage on mount", () => {
    localStorage.setItem("bookshelf-left-pane-sizes", JSON.stringify([250, 750]));
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });
  });

  it("should log error if localStorage data is malformed", () => {
    localStorage.setItem("bookshelf-left-pane-sizes", "invalid-json");
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to parse bookshelf-left-pane-sizes"),
    );
  });

  it("should ignore non-array or non-number array in localStorage", () => {
    localStorage.setItem("bookshelf-left-pane-sizes", JSON.stringify({ not: "an-array" }));
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    localStorage.setItem("bookshelf-left-pane-sizes", JSON.stringify(["not", "numbers"]));
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });
  });

  it("marks BookGrid layout ready once Allotment reports a positive right-pane width", async () => {
    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    await waitFor(() => {
      expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "true");
    });
  });

  describe("while hidden", () => {
    /** Lays the bookshelf out `width` px wide. */
    const layOutAt = (width: number) =>
      vi
        .spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockReturnValue({ width, height: 600 } as DOMRect);

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("renders no grid while inactive", () => {
      renderWithProviders(inView(false), {
        preloadedState: defaultPreloadedState,
      });

      expect(screen.queryByTestId("book-grid")).not.toBeInTheDocument();
      expect(screen.getByTestId("allotment")).toBeInTheDocument();
    });

    it("mounts the grid when it becomes active", () => {
      const { rerender } = renderWithProviders(inView(false), {
        preloadedState: defaultPreloadedState,
      });

      rerender(inView(true));

      expect(screen.getByTestId("book-grid")).toBeInTheDocument();
    });

    it("waits for Allotment again when the width changed while hidden", () => {
      layOutAt(1000);
      const { rerender } = renderWithProviders(inView(true), {
        preloadedState: defaultPreloadedState,
      });
      expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "true");

      rerender(inView(false));
      layOutAt(1200);
      rerender(inView(true));
      expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "false");

      act(() => allotment.onChange?.([200, 1000]));
      expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "true");
    });

    it("does not wait when the width is unchanged", () => {
      layOutAt(1000);
      const { rerender } = renderWithProviders(inView(true), {
        preloadedState: defaultPreloadedState,
      });

      rerender(inView(false));
      rerender(inView(true));

      expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "true");
    });

    // A minimised window, or no layout at all.
    it("does not wait when it measures no width", () => {
      layOutAt(1000);
      const { rerender } = renderWithProviders(inView(true), {
        preloadedState: defaultPreloadedState,
      });

      rerender(inView(false));
      layOutAt(0);
      rerender(inView(true));

      expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "true");
    });
  });

  it.each([
    ["empty array", []],
    ["single pane", [200]],
    ["zero right-pane width", [200, 0]],
  ])("keeps BookGrid layout not ready when Allotment reports %s", async (_label, sizes) => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    localStorage.setItem("bookshelf-left-pane-sizes", JSON.stringify(sizes));
    setItemSpy.mockClear();

    renderWithProviders(<Bookshelf />, { preloadedState: defaultPreloadedState });

    await waitFor(
      () => {
        expect(setItemSpy).toHaveBeenCalledWith("bookshelf-left-pane-sizes", JSON.stringify(sizes));
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId("book-grid")).toHaveAttribute("data-layout-ready", "false");
  });
});
