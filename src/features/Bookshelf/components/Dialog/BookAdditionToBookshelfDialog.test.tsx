import { open } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDragDropEvent } from "../../../../hooks/useDragDropEvent";
import i18n from "../../../../i18n/config";
import { renderWithProviders } from "../../../../test/utils";
import BookAdditionToBookshelfDialog from "./BookAdditionToBookshelfDialog";

vi.mock("../../../../hooks/useDragDropEvent", () => ({
  useDragDropEvent: vi.fn(),
}));

describe("BookAdditionToBookshelfDialog", () => {
  const user = userEvent.setup();
  const onAddBooks = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Verify that the dialog is not visible when open is false
  it("should not be visible when open is false", () => {
    renderWithProviders(
      <BookAdditionToBookshelfDialog open={false} onAddBooks={onAddBooks} onClose={onClose} />,
    );
    expect(screen.queryByText(i18n.t("bookshelf.book-addition.title"))).not.toBeInTheDocument();
  });

  // Verify that the dialog is visible when open is true
  it("should be visible when open is true", () => {
    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );
    expect(screen.getByText(i18n.t("bookshelf.book-addition.title"))).toBeInTheDocument();
  });

  // Verify that onAddBooks is called when files are selected and OK is clicked
  it("should call onAddBooks when files are selected and OK is clicked", async () => {
    vi.mocked(open).mockResolvedValue(["/path/to/book1.epub", "/path/to/book2.zip"]);

    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );

    const selectButton = screen.getByText(i18n.t("bookshelf.book-addition.select-file"));
    await user.click(selectButton);

    await waitFor(() => {
      expect(screen.getByText("book1.epub")).toBeInTheDocument();
      expect(screen.getByText("book2.zip")).toBeInTheDocument();
    });

    const okButton = screen.getByText(i18n.t("bookshelf.book-addition.ok-button"));
    await user.click(okButton);

    expect(onAddBooks).toHaveBeenCalledWith(["/path/to/book1.epub", "/path/to/book2.zip"]);
    expect(onClose).toHaveBeenCalled();
  });

  // Verify that selected files can be removed from the list
  it("should allow removing selected files", async () => {
    vi.mocked(open).mockResolvedValue(["/path/to/book1.epub"]);

    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );

    const selectButton = screen.getByText(i18n.t("bookshelf.book-addition.select-file"));
    await user.click(selectButton);

    await waitFor(() => {
      expect(screen.getByText("book1.epub")).toBeInTheDocument();
    });

    const removeButton = screen.getByRole("button", {
      name: i18n.t("bookshelf.book-addition.remove-file", { name: "book1.epub" }),
    });
    await user.click(removeButton);

    expect(screen.queryByText("book1.epub")).not.toBeInTheDocument();
  });

  // Verify that onClose is called when the cancel button is clicked
  it("should call onClose when cancel is clicked", async () => {
    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );

    const cancelButton = screen.getByText(i18n.t("bookshelf.book-addition.cancel-button"));
    await user.click(cancelButton);

    expect(onClose).toHaveBeenCalled();
  });

  // Verify that drag and drop events are correctly handled
  it("should handle drag and drop events", async () => {
    let capturedCallbacks: Parameters<typeof useDragDropEvent>[0] | undefined;
    vi.mocked(useDragDropEvent).mockImplementation((c) => {
      capturedCallbacks = c;
    });

    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );

    // Simulate drag enter
    capturedCallbacks?.onDrag?.();
    // Simulate drop
    capturedCallbacks?.onDrop?.(["/dragged/book.epub"]);

    await waitFor(() => {
      expect(screen.getByText("book.epub")).toBeInTheDocument();
    });
  });

  // Verify that an error log is output if opening the file selection dialog fails
  it("should log error if open dialog fails", async () => {
    vi.mocked(open).mockRejectedValue(new Error("Open failed"));

    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );

    const selectButton = screen.getByText(i18n.t("bookshelf.book-addition.select-file"));
    await user.click(selectButton);

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("Failed to open the file selection dialog"),
      );
    });
  });

  // Verify that single file selection is handled correctly
  it("should handle single file selection", async () => {
    vi.mocked(open).mockResolvedValue("/path/to/single.epub");

    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );

    const selectButton = screen.getByText(i18n.t("bookshelf.book-addition.select-file"));
    await user.click(selectButton);

    await waitFor(() => {
      expect(screen.getByText("single.epub")).toBeInTheDocument();
    });
  });

  it("names each remove button after its file", async () => {
    vi.mocked(open).mockResolvedValue(["/path/a.zip", "/path/b.zip", "/path/c.zip"]);
    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-addition.select-file") }),
    );
    expect(
      await screen.findByRole("button", {
        name: i18n.t("bookshelf.book-addition.remove-file", { name: "a.zip" }),
      }),
    ).toBeInTheDocument();
  });

  it("keeps the focus on a remove button, then on Select files, as files are removed", async () => {
    vi.mocked(open).mockResolvedValue(["/path/a.zip", "/path/b.zip", "/path/c.zip"]);
    renderWithProviders(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-addition.select-file") }),
    );
    const removeButton = (name: string) =>
      screen.getByRole("button", {
        name: i18n.t("bookshelf.book-addition.remove-file", { name }),
      });

    const removeA = await screen.findByRole("button", {
      name: i18n.t("bookshelf.book-addition.remove-file", { name: "a.zip" }),
    });
    act(() => {
      removeA.focus();
    });
    await user.keyboard("{Enter}");
    expect(removeButton("b.zip")).toHaveFocus();

    act(() => {
      removeButton("c.zip").focus();
    });
    await user.keyboard("{Enter}");
    expect(removeButton("b.zip")).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-addition.select-file") }),
    ).toHaveFocus();
  });

  it("only enables the window drag-drop listener while open", () => {
    const { rerender } = renderWithProviders(
      <BookAdditionToBookshelfDialog open={false} onAddBooks={onAddBooks} onClose={onClose} />,
    );
    expect(vi.mocked(useDragDropEvent).mock.lastCall?.[0].enabled).toBe(false);

    rerender(
      <BookAdditionToBookshelfDialog open={true} onAddBooks={onAddBooks} onClose={onClose} />,
    );
    expect(vi.mocked(useDragDropEvent).mock.lastCall?.[0].enabled).toBe(true);
  });
});
