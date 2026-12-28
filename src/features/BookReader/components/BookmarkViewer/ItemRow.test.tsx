import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMockBookmark } from "../../../../test/factories";
import { renderWithProviders } from "../../../../test/utils";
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

  it.each([false, true])(
    "names the option after the bookmark and its page (picture: %s)",
    (picture) => {
      renderRow(false, picture);

      expect(
        screen.getByRole("option", { name: /A rather long name of a bookmark\s*Page 5/ }),
      ).toBeInTheDocument();
    },
  );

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
