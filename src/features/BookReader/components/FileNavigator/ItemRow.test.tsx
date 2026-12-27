import { createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMockDirEntry } from "../../../../test/factories";
import { renderWithProviders } from "../../../../test/utils";
import { ItemRow } from "./ItemRow";

describe("FileNavigator/ItemRow", () => {
  const user = userEvent.setup();

  const mockFile = createMockDirEntry({
    name: "test-file.zip",
    isDirectory: false,
  });

  const mockDir = createMockDirEntry({
    name: "test-folder",
    isDirectory: true,
  });

  it("should render entry name correctly", () => {
    renderWithProviders(<ItemRow entry={mockFile} index={0} selected={false} />);
    expect(screen.getByText("test-file.zip")).toBeInTheDocument();
  });

  it.each([
    ["folder", true, "FolderIcon"],
    ["folder.zip", true, "FolderIcon"],
    ["book.zip", false, "FolderZipOutlinedIcon"],
    ["book.pdf", false, "PictureAsPdfOutlinedIcon"],
    ["book.epub", false, "AutoStoriesOutlinedIcon"],
    ["book.txt", false, "InsertDriveFileOutlinedIcon"],
  ])("shows what %s is (a folder: %s) before its name", (name, isDirectory, icon) => {
    renderWithProviders(
      <ItemRow entry={createMockDirEntry({ name, isDirectory })} index={0} selected={false} />,
    );

    expect(screen.getByRole("option", { name }).firstElementChild).toBe(screen.getByTestId(icon));
  });

  it("should call onClick with correct arguments when clicked", async () => {
    const onClick = vi.fn();
    renderWithProviders(<ItemRow entry={mockFile} index={0} selected={false} onClick={onClick} />);

    await user.click(screen.getByRole("option"));
    expect(onClick).toHaveBeenCalledWith(expect.anything(), mockFile);
  });

  it("shows a spinner over its end while the folder is looked into", () => {
    const { rerender } = renderWithProviders(
      <ItemRow entry={mockDir} index={0} selected={false} />,
    );
    expect(screen.queryByRole("progressbar", { hidden: true })).not.toBeInTheDocument();

    rerender(<ItemRow entry={mockDir} index={0} selected={false} isBusy />);

    const spinner = screen.getByRole("progressbar", { hidden: true });
    expect(spinner.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole("option", { name: "test-folder" })).not.toContainElement(spinner);
  });

  it("is a listbox option that only the listbox focuses", () => {
    renderWithProviders(<ItemRow entry={mockFile} index={0} selected={true} id="row-0" />);
    const option = screen.getByRole("option", { name: "test-file.zip" });

    expect(option).toHaveAttribute("id", "row-0");
    expect(option).toHaveAttribute("aria-selected", "true");
    expect(option).toHaveAttribute("tabindex", "-1");
    expect(option).not.toHaveClass("Mui-focusVisible");
  });

  it("draws the keyboard's active row as focused", () => {
    renderWithProviders(
      <ItemRow entry={mockFile} index={0} selected={false} keyboardActive={true} />,
    );

    expect(screen.getByRole("option")).toHaveClass("Mui-focusVisible");
  });

  it("shows its tooltip while keyboard-active", () => {
    renderWithProviders(
      <ItemRow entry={mockFile} index={0} selected={false} keyboardActive={true} />,
    );

    expect(screen.getByRole("tooltip")).toHaveTextContent("test-file.zip");
  });

  it("does not take focus on a right-click", () => {
    renderWithProviders(<ItemRow entry={mockFile} index={0} selected={false} />);
    const row = screen.getByRole("option");

    const right = createEvent.mouseDown(row, { button: 2, cancelable: true });
    fireEvent(row, right);
    const left = createEvent.mouseDown(row, { button: 0, cancelable: true });
    fireEvent(row, left);

    expect(right.defaultPrevented).toBe(true);
    expect(left.defaultPrevented).toBe(false);
  });

  it("should have Mui-selected class when selected is true", () => {
    renderWithProviders(<ItemRow entry={mockFile} index={0} selected={true} />);
    const button = screen.getByRole("option");
    expect(button).toHaveClass("Mui-selected");
  });

  describe("the browse button", () => {
    const button = () => screen.getByTestId("browse-button");

    it.each([
      ["a folder", mockDir],
      ["a PDF", createMockDirEntry({ name: "book.pdf" })],
    ])("is not there on %s", (_, entry) => {
      renderWithProviders(<ItemRow entry={entry} index={0} selected={false} />);
      expect(screen.queryByTestId("browse-button")).not.toBeInTheDocument();
    });

    it("enters the archive without opening it, and takes no focus", async () => {
      const onClick = vi.fn();
      const onBrowse = vi.fn();
      renderWithProviders(
        <ItemRow
          entry={mockFile}
          index={0}
          selected={false}
          onClick={onClick}
          onBrowse={onBrowse}
        />,
      );

      await user.click(button());

      expect(onBrowse).toHaveBeenCalledExactlyOnceWith(expect.anything(), mockFile);
      expect(onClick).not.toHaveBeenCalled();
      expect(document.body).toHaveFocus();
      expect(button()).not.toHaveAttribute("tabindex");
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("does nothing when it is pressed and let go on the row, or the other way round", async () => {
      const onClick = vi.fn();
      const onBrowse = vi.fn();
      renderWithProviders(
        <ItemRow
          entry={mockFile}
          index={0}
          selected={false}
          onClick={onClick}
          onBrowse={onBrowse}
        />,
      );
      const row = screen.getByRole("option");

      await user.pointer([
        { keys: "[MouseLeft>]", target: button() },
        { keys: "[/MouseLeft]", target: row },
        { keys: "[MouseLeft>]", target: row },
        { keys: "[/MouseLeft]", target: button() },
      ]);

      expect(onClick).not.toHaveBeenCalled();
      expect(onBrowse).not.toHaveBeenCalled();
    });

    it("says what it does in the row's tooltip, also while that closes", async () => {
      renderWithProviders(<ItemRow entry={mockFile} index={0} selected={false} />);

      await user.hover(button());
      expect(await screen.findByRole("tooltip")).toHaveTextContent(/^Browse folders$/);
      await user.unhover(button());
      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Browse folders$/);
      await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());

      await user.hover(screen.getByRole("option"));
      expect(await screen.findByRole("tooltip")).toHaveTextContent(/^test-file.zip$/);
    });

    it("leaves the name in the keyboard's tooltip once the pointer has gone", async () => {
      renderWithProviders(<ItemRow entry={mockFile} index={0} selected={false} keyboardActive />);

      await user.hover(button());
      expect(await screen.findByRole("tooltip")).toHaveTextContent(/^Browse folders$/);
      await user.unhover(button());

      await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent(/^test-file.zip$/));
    });
  });

  describe("the menu", () => {
    const mockPdf = createMockDirEntry({ name: "book.pdf" });

    it.each([
      [
        "a folder",
        mockDir,
        [
          ["Open folder", "enter"],
          ["Open as book", "open"],
        ],
      ],
      [
        "an archive",
        mockFile,
        [
          ["Open as book", "open"],
          ["Browse folders", "enter"],
        ],
      ],
      ["a PDF", mockPdf, [["Open", "open"]]],
    ])("of %s offers what can be done with it", async (_, entry, items) => {
      const actions = { enter: vi.fn(), open: vi.fn() };
      const onClick = vi.fn();
      renderWithProviders(
        <ItemRow
          entry={entry}
          index={0}
          selected={false}
          onClick={onClick}
          onEnter={actions.enter}
          onOpenAsBook={actions.open}
        />,
      );

      for (const [index, [label, action]] of items.entries()) {
        fireEvent.contextMenu(screen.getByRole("option"));
        const names = screen.getAllByRole("menuitem").map((item) => item.textContent);
        expect(names).toEqual(items.map(([name]) => name));
        await user.click(screen.getAllByRole("menuitem")[index]);

        expect(actions[action as keyof typeof actions], label).toHaveBeenCalledExactlyOnceWith(
          entry,
        );
        await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      }
      expect(onClick).not.toHaveBeenCalled();
    });
  });
});
