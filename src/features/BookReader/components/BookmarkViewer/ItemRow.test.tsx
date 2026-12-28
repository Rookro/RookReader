import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMockBookmark } from "../../../../test/factories";
import { renderWithProviders } from "../../../../test/utils";
import { ItemRow } from "./ItemRow";

describe("BookmarkViewer/ItemRow", () => {
  const user = userEvent.setup();
  const bookmark = createMockBookmark({ name: "A rather long name of a bookmark", pageIndex: 4 });

  const renderRow = (keyboardActive = false) =>
    renderWithProviders(
      <ItemRow
        bookmark={bookmark}
        keyboardActive={keyboardActive}
        onJump={vi.fn()}
        onRename={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

  it("shows the full name while hovered", async () => {
    renderRow();

    await user.hover(screen.getByRole("option"));

    expect((await screen.findByRole("tooltip")).textContent).toBe(bookmark.name);
  });

  it("shows the full name while keyboard-active", () => {
    renderRow(true);

    expect(screen.getByRole("tooltip").textContent).toBe(bookmark.name);
  });

  it("names the option after the bookmark and its page", () => {
    renderRow();

    expect(
      screen.getByRole("option", { name: /A rather long name of a bookmark\s*Page 5/ }),
    ).toBeInTheDocument();
  });

  // On Linux the menu opens on the press, before a text field has lost the focus.
  it("does not give the focus back to a text field when its menu closes", async () => {
    renderWithProviders(
      <>
        <input aria-label="Path" />
        <ItemRow bookmark={bookmark} onJump={vi.fn()} onRename={vi.fn()} onRemove={vi.fn()} />
      </>,
    );
    screen.getByRole("textbox", { name: "Path" }).focus();
    fireEvent.contextMenu(screen.getByText(bookmark.name));
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Path" })).not.toHaveFocus();
  });
});
