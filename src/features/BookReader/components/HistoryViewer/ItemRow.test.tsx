import { createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import type { BookWithState } from "../../../../domain/entities";
import { createMockBookWithState } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { ItemRow as ItemRowWithDay } from "./ItemRow";

/** The row on a day after every mock book was opened. */
const ItemRow = (props: Omit<ComponentProps<typeof ItemRowWithDay>, "today">) => (
  <ItemRowWithDay {...props} today={new Date(2026, 11, 28).getTime()} />
);

describe("HistoryViewer/ItemRow", () => {
  const user = userEvent.setup();

  const mockBook = createMockBookWithState({
    id: 1,
    filePath: "/path/to/book.zip",
    displayName: "Test Book",
  });

  const mockDir = createMockBookWithState({
    id: 2,
    filePath: "/path/to/folder",
    displayName: "Test Folder",
    itemType: "directory",
  });

  const preloadedState = createBasePreloadedState();
  preloadedState.history = {
    ...preloadedState.history,
    recentlyReadBooks: [mockBook, mockDir],
    status: "idle",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render display name correctly", () => {
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={false} />, {
      preloadedState,
    });
    expect(screen.getByText("Test Book")).toBeInTheDocument();
  });

  describe("content", () => {
    const at = new Date(2026, 11, 28, 9, 21);
    const spoken = at.toLocaleString("en-US");
    const row = (overrides: Partial<BookWithState>) => {
      const entry = createMockBookWithState({
        displayName: "Test Book",
        lastOpenedAt: at.toISOString(),
        ...overrides,
      });
      return renderWithProviders(<ItemRow entry={entry} index={0} selected={false} />, {
        preloadedState,
      });
    };
    const bar = () => screen.queryByRole("progressbar", { hidden: true });

    it("shows a comic's page and the time of today", () => {
      row({ lastReadPageIndex: 12, totalPages: 200 });
      expect(screen.getByText("13 / 200")).toBeInTheDocument();
      expect(screen.getByText(/^9:21\sAM$/)).toBeInTheDocument();
      expect(bar()).toHaveAttribute("aria-valuenow", "6.5");
      expect(screen.getByRole("option")).toHaveAccessibleName(
        `Test Book, page 13 of 200, Last opened: ${spoken}`,
      );
    });

    it("shows a novel's progress", () => {
      row({ progress: 0.426, totalPages: 0 });
      expect(screen.getByText("42%")).toBeInTheDocument();
      expect(bar()).toHaveAttribute("aria-valuenow", "42.6");
      expect(screen.getByRole("option")).toHaveAccessibleName(
        `Test Book, 42% read, Last opened: ${spoken}`,
      );
    });

    it("shows no position for a novel that has none recorded", () => {
      row({ progress: null, totalPages: 0 });
      expect(bar()).not.toBeInTheDocument();
      expect(screen.getByRole("option")).toHaveAccessibleName(`Test Book, Last opened: ${spoken}`);
    });

    it("names yesterday", () => {
      row({ lastOpenedAt: new Date(2026, 11, 27, 9, 21).toISOString() });
      expect(screen.getByText("Yesterday")).toBeInTheDocument();
    });

    it("shows the cover, which adds nothing to the row's name", () => {
      row({ thumbnailPath: "cover.jpg" });
      const cover = screen.getByRole("option").querySelector("img");
      expect(cover).toHaveAttribute("src", "asset://cover.jpg");
      expect(cover).toHaveAttribute("alt", "");
    });

    it("has no icon for a folder", () => {
      row({ itemType: "directory" });
      expect(screen.getByRole("option").querySelector("svg")).not.toBeInTheDocument();
    });
  });

  it("should call onClick with correct arguments when clicked", async () => {
    const onClick = vi.fn();
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={false} onClick={onClick} />, {
      preloadedState,
    });

    await user.click(screen.getByRole("option"));
    expect(onClick).toHaveBeenCalledWith(expect.anything(), mockBook, 0);
  });

  it("is a listbox option that only the listbox focuses", () => {
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={true} id="row-0" />, {
      preloadedState,
    });
    const option = screen.getByRole("option", { name: /^Test Book,/ });

    expect(option).toHaveAttribute("id", "row-0");
    expect(option).toHaveAttribute("aria-selected", "true");
    expect(option).toHaveAttribute("tabindex", "-1");
    expect(option).not.toHaveClass("Mui-focusVisible");
  });

  it("draws the keyboard's active row as focused", () => {
    renderWithProviders(
      <ItemRow entry={mockBook} index={0} selected={false} keyboardActive={true} />,
      { preloadedState },
    );

    expect(screen.getByRole("option")).toHaveClass("Mui-focusVisible");
  });

  it("shows its tooltip while keyboard-active", () => {
    renderWithProviders(
      <ItemRow entry={mockBook} index={0} selected={false} keyboardActive={true} />,
      { preloadedState },
    );

    expect(screen.getByRole("tooltip")).toHaveTextContent("/path/to/book.zip");
  });

  it("should open context menu on right click", async () => {
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={false} />, {
      preloadedState,
    });

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Test Book") });

    // Check if menu items are visible
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText("Remove history")).toBeInTheDocument();
  });

  // On Linux the menu opens on the press, before a text field has lost the focus.
  it("does not give the focus back to a text field when its menu closes", async () => {
    renderWithProviders(
      <>
        <input aria-label="Search" />
        <ItemRow entry={mockBook} index={0} selected={false} />
      </>,
      { preloadedState },
    );
    screen.getByRole("textbox", { name: "Search" }).focus();
    fireEvent.contextMenu(screen.getByText("Test Book"));
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Search" })).not.toHaveFocus();
  });

  it("does not focus the row on a right-button mousedown", () => {
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={false} />, {
      preloadedState,
    });
    const row = screen.getByRole("option");

    const right = createEvent.mouseDown(row, { button: 2, cancelable: true });
    fireEvent(row, right);
    const left = createEvent.mouseDown(row, { button: 0, cancelable: true });
    fireEvent(row, left);

    expect(right.defaultPrevented).toBe(true);
    expect(left.defaultPrevented).toBe(false);
  });

  it("should have Mui-selected class when selected is true", () => {
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={true} />, {
      preloadedState,
    });
    const button = screen.getByRole("option");
    expect(button).toHaveClass("Mui-selected");
  });

  it("should call onClick when 'Open' is clicked in context menu", async () => {
    const onClick = vi.fn();
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={false} onClick={onClick} />, {
      preloadedState,
    });

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Test Book") });
    const openButton = screen.getByText("Open");
    await user.click(openButton);

    expect(onClick).toHaveBeenCalledWith(expect.anything(), mockBook, 0);
  });

  it("should call clearReadingHistory when 'Remove history' is clicked in context menu", async () => {
    renderWithProviders(<ItemRow entry={mockBook} index={0} selected={false} />, {
      preloadedState,
    });

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Test Book") });
    const removeButton = screen.getByText("Remove history");
    await user.click(removeButton);

    await waitFor(() => {
      expect(api.clearReadingHistory).toHaveBeenCalledWith(mockBook.id);
    });
  });
  describe("last opened tooltip", () => {
    it("should format the stored UTC timestamp for the active locale", async () => {
      const entry = createMockBookWithState({
        id: 3,
        displayName: "Dated Book",
        lastOpenedAt: "2026-08-24T12:34:56Z",
      });
      const expected = new Date("2026-08-24T12:34:56Z").toLocaleString("en-US");

      renderWithProviders(<ItemRow entry={entry} index={0} selected={false} />, {
        preloadedState,
      });
      await user.hover(screen.getByText("Dated Book"));

      expect(await screen.findByRole("tooltip")).toHaveTextContent(`Last opened: ${expected}`);
    });

    it("should fall back to the raw value when the timestamp cannot be parsed", async () => {
      const entry = createMockBookWithState({
        id: 4,
        displayName: "Broken Book",
        lastOpenedAt: "not-a-date",
      });

      renderWithProviders(<ItemRow entry={entry} index={0} selected={false} />, {
        preloadedState,
      });
      // The title and the page, with nothing in the date's place.
      expect(screen.getByRole("option")).toHaveTextContent(/^Broken Book1 \/ 100$/);
      await user.hover(screen.getByText("Broken Book"));

      expect(await screen.findByRole("tooltip")).toHaveTextContent("Last opened: not-a-date");
    });
  });
});
