import { open } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={false}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
    );
    expect(screen.queryByText(i18n.t("bookshelf.book-addition.title"))).not.toBeInTheDocument();
  });

  // Verify that the dialog is visible when open is true
  it("should be visible when open is true", () => {
    renderWithProviders(
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
    );
    expect(screen.getByText(i18n.t("bookshelf.book-addition.title"))).toBeInTheDocument();
  });

  it("tells where the books go", () => {
    renderWithProviders(
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
    );
    expect(screen.getByText("Adding to: Manga")).toBeVisible();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Adding to: Manga");
  });

  // Verify that onAddBooks is called when files are selected and OK is clicked
  it("should call onAddBooks when files are selected and OK is clicked", async () => {
    vi.mocked(open).mockResolvedValue(["/path/to/book1.epub", "/path/to/book2.zip"]);

    renderWithProviders(
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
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
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={false}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
    );
    expect(vi.mocked(useDragDropEvent).mock.lastCall?.[0].enabled).toBe(false);

    rerender(
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={true}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />,
    );
    expect(vi.mocked(useDragDropEvent).mock.lastCall?.[0].enabled).toBe(true);
  });

  describe("folders", () => {
    const FOLDER = "FolderOutlinedIcon";
    const FILE = "InsertDriveFileOutlinedIcon";
    const dialog = (open = true) => (
      <BookAdditionToBookshelfDialog
        destination="Adding to: Manga"
        open={open}
        onAddBooks={onAddBooks}
        onClose={onClose}
      />
    );
    const press = (key: "select-file" | "select-folder" | "ok-button" | "cancel-button") =>
      user.click(screen.getByRole("button", { name: i18n.t(`bookshelf.book-addition.${key}`) }));
    const drop = (paths: string[]) =>
      act(async () => vi.mocked(useDragDropEvent).mock.lastCall?.[0].onDrop?.(paths));
    /** The icon of each listed item, by the item's name. */
    const icons = () =>
      Object.fromEntries(
        screen
          .getAllByRole("listitem")
          .map((row) => [
            row.querySelector("[title]")?.textContent,
            within(row).queryByTestId(FOLDER) ? FOLDER : FILE,
          ]),
      );

    it("picks several folders", async () => {
      vi.mocked(open).mockResolvedValue(["/books/Vol 1", "/books/Vol 2"]);
      renderWithProviders(dialog());

      await press("select-folder");

      expect(open).toHaveBeenCalledWith({ multiple: true, directory: true });
      await screen.findByText("Vol 1");
      expect(icons()).toEqual({ "Vol 1": FOLDER, "Vol 2": FOLDER });
      expect(api.filterDirectories).not.toHaveBeenCalled();
    });

    it("shows which dropped items are folders", async () => {
      vi.mocked(api.filterDirectories).mockResolvedValueOnce(["/a/x.zip"]);
      renderWithProviders(dialog());

      await drop(["/a/x.zip", "/a/b.zip"]);

      expect(api.filterDirectories).toHaveBeenCalledWith(["/a/x.zip", "/a/b.zip"]);
      expect(icons()).toEqual({ "x.zip": FOLDER, "b.zip": FILE });
    });

    it("lists dropped items before it knows which are folders", async () => {
      vi.mocked(api.filterDirectories).mockReturnValueOnce(new Promise(() => {}));
      renderWithProviders(dialog());

      await drop(["/a/Vol 1", "/a/b.zip"]);

      expect(icons()).toEqual({ "Vol 1": FILE, "b.zip": FILE });
    });

    it("keeps the file icon and logs when the check fails", async () => {
      vi.mocked(api.filterDirectories).mockRejectedValueOnce(new Error("no"));
      renderWithProviders(dialog());

      await drop(["/a/Vol 1"]);

      expect(icons()).toEqual({ "Vol 1": FILE });
      expect(error).toHaveBeenCalledTimes(1);
    });

    it("adds files and folders picked one after the other together", async () => {
      renderWithProviders(dialog());

      vi.mocked(open).mockResolvedValueOnce(["/a.zip"]);
      await press("select-file");
      vi.mocked(open).mockResolvedValueOnce(["/Vol 1", "/a.zip"]);
      await press("select-folder");
      await screen.findByText("Vol 1");
      await press("ok-button");

      expect(onAddBooks).toHaveBeenCalledWith(["/a.zip", "/Vol 1"]);
    });

    it("starts empty after it was closed before the check answered", async () => {
      let answer: (folders: string[]) => void = () => {};
      vi.mocked(api.filterDirectories).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { rerender } = renderWithProviders(dialog());
      await drop(["/a/Vol 1"]);

      await press("cancel-button");
      rerender(dialog(false));
      await act(async () => answer(["/a/Vol 1"]));
      rerender(dialog());

      expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
      expect(error).not.toHaveBeenCalled();
    });

    it("says that a folder becomes one book", () => {
      renderWithProviders(dialog());
      expect(screen.getByText("Each folder of images becomes one book.")).toBeInTheDocument();
    });
  });
});
