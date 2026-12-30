import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMockBookmark } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { ItemRow } from "./ItemRow";

vi.mock("../PagePicture", () => ({
  default: ({ index }: { index: number }) => <div data-testid="picture" data-index={index} />,
}));

describe("BookmarkViewer/ItemRow", () => {
  const user = userEvent.setup();
  const bookmark = createMockBookmark({ name: "A rather long name of a bookmark", pageIndex: 4 });

  const renderRow = (keyboardActive = false, showsPicture = false) =>
    renderWithProviders(
      <ItemRow
        bookmark={bookmark}
        keyboardActive={keyboardActive}
        showsPicture={showsPicture}
        onJump={vi.fn()}
        onRename={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

  it("shows the page as a picture", () => {
    renderRow(false, true);

    expect(screen.getByTestId("picture")).toHaveAttribute("data-index", "4");
    expect(screen.getByTestId("picture").parentElement).toHaveStyle({
      width: "60px",
      height: "84px",
    });
    expect(screen.getByRole("option")).toHaveStyle({ height: "94px" });
  });

  it("shows only text for a novel", () => {
    renderRow();

    expect(screen.queryByTestId("picture")).not.toBeInTheDocument();
  });

  it.each([false, true])("shows the full name while hovered (picture: %s)", async (picture) => {
    renderRow(false, picture);

    await user.hover(screen.getByRole("option"));

    expect((await screen.findByRole("tooltip")).textContent).toBe(bookmark.name);
  });

  it.each([false, true])("shows the full name while keyboard-active (picture: %s)", (picture) => {
    renderRow(true, picture);

    expect(screen.getByRole("tooltip").textContent).toBe(bookmark.name);
  });

  /** Renders the row of a bookmark on the fifth page or section, in a book with these entries. */
  const renderNamed = (name: string, showsPicture: boolean, entries: string[]) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = entries;
    renderWithProviders(
      <ItemRow
        bookmark={createMockBookmark({ name, pageIndex: 4 })}
        showsPicture={showsPicture}
        onJump={vi.fn()}
        onRename={vi.fn()}
        onRemove={vi.fn()}
      />,
      { preloadedState },
    );
  };
  const sections = ["Cover", "Contents", "Chapter 1", "Chapter 2", "Chapter 3"];

  it.each([
    ["the page of a comic", true, /^A favourite\s*Page 5$/],
    ["the section of a novel", false, /^A favourite\s*Chapter 3$/],
  ])("tells %s below the name", (_what, showsPicture, name) => {
    renderNamed("A favourite", showsPicture, sections);

    expect(screen.getByRole("option", { name })).toBeInTheDocument();
  });

  it.each([
    ["Page 5", true],
    ["Chapter 3", false],
  ])("does not say %s twice", (name, showsPicture) => {
    renderNamed(name, showsPicture, sections);

    expect(screen.getByRole("option", { name })).toBeInTheDocument();
    expect(screen.getAllByText(name)).toHaveLength(1);
  });

  it("shows the name alone while the sections of a novel are not known", () => {
    renderNamed("A favourite", false, []);

    expect(screen.getByRole("option", { name: "A favourite" })).toBeInTheDocument();
  });

  it("cuts a long section name, and shows it in full while hovered", async () => {
    renderNamed("A favourite", false, sections);
    expect(screen.getByText("Chapter 3")).toHaveClass("MuiTypography-noWrap");

    await user.hover(screen.getByRole("option"));

    expect((await screen.findByRole("tooltip")).textContent).toBe("A favouriteChapter 3");
  });

  // On Linux the menu opens on the press, before a text field has lost the focus.
  it("does not give the focus back to a text field when its menu closes", async () => {
    renderWithProviders(
      <>
        <input aria-label="Path" />
        <ItemRow
          bookmark={bookmark}
          showsPicture={false}
          onJump={vi.fn()}
          onRename={vi.fn()}
          onRemove={vi.fn()}
        />
      </>,
    );
    screen.getByRole("textbox", { name: "Path" }).focus();
    fireEvent.contextMenu(screen.getByText(bookmark.name));
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Path" })).not.toHaveFocus();
  });
});
