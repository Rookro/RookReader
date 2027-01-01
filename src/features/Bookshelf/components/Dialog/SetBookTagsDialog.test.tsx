import { error as logError } from "@tauri-apps/plugin-log";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import type { Tag } from "../../../../domain/entities";
import { createMockBookWithState, createMockTag } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { ErrorCode } from "../../../../types/Error";
import SetBookTagsDialog from "./SetBookTagsDialog";

describe("SetBookTagsDialog", () => {
  const user = userEvent.setup();

  const mockTags: Tag[] = [
    { id: 1, name: "Tag 1", colorCode: "#ff0000" },
    { id: 2, name: "Tag 2", colorCode: "#00ff00" },
  ];

  const bookWithTags = (id: number, tagIds: number[] = []) =>
    createMockBookWithState({ id, tagIds });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should initialize checkboxes from book.tagIds immediately without IPC", () => {
    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [1])]}
        availableTags={mockTags}
        onClose={vi.fn()}
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes[0]).toBeChecked(); // Tag 1 (id: 1) should be checked
    expect(checkboxes[1]).not.toBeChecked(); // Tag 2 (id: 2) should not be checked
    expect(screen.getByRole("button", { name: /ok/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: "New tag" })).toBeEnabled();
  });

  it("should toggle selections and call setTagsForBooks on OK", async () => {
    vi.mocked(api.setTagsForBooks).mockResolvedValue(null);
    const onClose = vi.fn();

    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [])]}
        availableTags={mockTags}
        onClose={onClose}
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[1]); // Toggle Tag 2

    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => {
      expect(api.setTagsForBooks).toHaveBeenCalledTimes(1);
      expect(api.setTagsForBooks).toHaveBeenCalledWith([{ bookId: 123, tagIds: [2] }]);
      expect(onClose).toHaveBeenCalledWith("confirmed");
    });
  });

  it("should show 'no tags available' message when availableTags is empty", () => {
    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [])]}
        availableTags={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/No tags available/i)).toBeInTheDocument();
  });

  it("should log error if setTagsForBooks fails", async () => {
    vi.mocked(api.setTagsForBooks).mockRejectedValue(new Error("Update failed"));

    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [])]}
        availableTags={mockTags}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getAllByRole("checkbox")[0]);
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => {
      expect(logError).toHaveBeenCalledWith(expect.stringContaining("Failed to update book tags"));
    });
  });

  it("reports a save failure and keeps the dialog open", async () => {
    vi.mocked(api.setTagsForBooks).mockRejectedValue(new Error("Update failed"));
    const onClose = vi.fn();

    const { store } = renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [])]}
        availableTags={mockTags}
        onClose={onClose}
      />,
    );

    await user.click(screen.getAllByRole("checkbox")[0]);
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() =>
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "tag", code: ErrorCode.other },
      ]),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  // Tagging several books must keep each book's other tags
  it("shows tags on some of the books as partly checked and keeps them on save", async () => {
    const tags: Tag[] = [...mockTags, { id: 3, name: "Tag 3", colorCode: "#0000ff" }];
    vi.mocked(api.setTagsForBooks).mockResolvedValue(null);
    const onClose = vi.fn();

    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(10, [1, 2]), bookWithTags(11, [1])]}
        availableTags={tags}
        onClose={onClose}
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toHaveAttribute("data-indeterminate", "true");
    expect(checkboxes[2]).not.toBeChecked();

    await user.click(checkboxes[2]);
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
    expect(api.setTagsForBooks).toHaveBeenCalledTimes(1);
    expect(api.setTagsForBooks).toHaveBeenCalledWith([
      { bookId: 10, tagIds: [1, 2, 3] },
      { bookId: 11, tagIds: [1, 3] },
    ]);
  });

  it("goes through the states of a row on clicks on its name", async () => {
    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(10, [1]), bookWithTags(11)]}
        availableTags={mockTags}
        onClose={vi.fn()}
      />,
    );
    const checkbox = screen.getByRole("checkbox", { name: "Tag 1" });
    await waitFor(() => expect(checkbox).toBePartiallyChecked());

    await user.click(screen.getByText("Tag 1"));
    expect(checkbox).toBeChecked();

    await user.click(screen.getByText("Tag 1"));
    expect(checkbox).not.toBeChecked();
    expect(checkbox).not.toBePartiallyChecked();

    await user.click(screen.getByText("Tag 1"));
    expect(checkbox).toBePartiallyChecked();
  });

  it("reports cancelled on Cancel and on Esc", async () => {
    const onClose = vi.fn();

    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(10)]}
        availableTags={mockTags}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenLastCalledWith("cancelled");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenLastCalledWith("cancelled");
  });

  it("closes without saving when nothing changed", async () => {
    const onClose = vi.fn();

    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(10, [1]), bookWithTags(11, [1])]}
        availableTags={mockTags}
        onClose={onClose}
      />,
    );

    expect(screen.getAllByRole("checkbox")[0]).toBeChecked();
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
    expect(api.setTagsForBooks).not.toHaveBeenCalled();
  });

  it("should do nothing if handleSave is called while books is empty", async () => {
    vi.mocked(api.setTagsForBooks).mockResolvedValue(null);
    const onClose = vi.fn();

    renderWithProviders(
      <SetBookTagsDialog open={true} books={[]} availableTags={mockTags} onClose={onClose} />,
    );

    await user.click(screen.getByRole("button", { name: /ok/i }));
    expect(api.setTagsForBooks).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  describe("creating a tag", () => {
    const newTag = createMockTag({ id: 3, name: "New Tag", colorCode: "#F44336" });

    const clickNewTag = async () => {
      await user.click(screen.getByRole("button", { name: "New tag" }));
    };

    /** Enters the new tag and presses Create; the dialog closes once it is saved. */
    const submitNewTag = async () => {
      await clickNewTag();
      await user.type(screen.getByLabelText("Tag name"), "New Tag");
      await user.click(screen.getByRole("button", { name: "Create" }));
    };

    /** Presses Cancel in the create dialog, which hides the dialog behind it from the queries. */
    const cancelNewTag = async () => {
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByText("Create a Tag")).not.toBeInTheDocument());
    };

    const createTagFromDialog = async () => {
      await submitNewTag();
      await waitFor(() => expect(screen.queryByText("Create a Tag")).not.toBeInTheDocument());
    };

    it("opens the create-tag dialog from the create button", async () => {
      renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, [])]}
          availableTags={mockTags}
          onClose={vi.fn()}
        />,
      );

      await clickNewTag();

      expect(screen.getByText("Create a Tag")).toBeInTheDocument();
    });

    it("adds the created tag to every book when OK is pressed before the list refresh", async () => {
      vi.mocked(api.createTag).mockResolvedValue(newTag);
      vi.mocked(api.setTagsForBooks).mockResolvedValue(null);
      const onClose = vi.fn();

      renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, []), bookWithTags(11, [])]}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );

      await createTagFromDialog();
      await user.click(screen.getByRole("button", { name: /ok/i }));

      await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
      expect(api.setTagsForBooks).toHaveBeenCalledTimes(1);
      expect(api.setTagsForBooks).toHaveBeenCalledWith([
        { bookId: 10, tagIds: [3] },
        { bookId: 11, tagIds: [3] },
      ]);
    });

    it("ignores a creation that finishes after the dialog reopened for other books", async () => {
      let resolveCreate: (tag: Tag) => void = () => {};
      vi.mocked(api.createTag).mockReturnValue(
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
      );
      const onClose = vi.fn();
      const firstBooks = [bookWithTags(10, [])];
      const otherBooks = [bookWithTags(20, [])];

      const { rerender } = renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={firstBooks}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );
      await submitNewTag();
      await cancelNewTag();

      rerender(
        <SetBookTagsDialog
          open={false}
          books={firstBooks}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );
      rerender(
        <SetBookTagsDialog
          open={true}
          books={otherBooks}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );
      await act(async () => resolveCreate(newTag));
      rerender(
        <SetBookTagsDialog
          open={true}
          books={otherBooks}
          availableTags={[...mockTags, newTag]}
          onClose={onClose}
        />,
      );

      expect(screen.getAllByRole("checkbox")[2]).not.toBeChecked();
      await user.click(screen.getByRole("button", { name: /ok/i }));
      await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
      expect(api.setTagsForBooks).not.toHaveBeenCalled();
    });

    it("closes only the create-tag dialog on Escape or a backdrop click", async () => {
      const onClose = vi.fn();

      renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, [])]}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );

      await clickNewTag();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByText("Create a Tag")).not.toBeInTheDocument());

      await clickNewTag();
      const createDialog = screen.getByRole("dialog", { name: "Create a Tag" });
      await user.click(createDialog.parentElement as HTMLElement);
      await waitFor(() => expect(screen.queryByText("Create a Tag")).not.toBeInTheDocument());

      expect(screen.getByText("Set Tags")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("checks the created tag and adds it to every book on OK", async () => {
      const books = [bookWithTags(10, [1]), bookWithTags(11, [])];
      vi.mocked(api.createTag).mockResolvedValue(newTag);
      vi.mocked(api.setTagsForBooks).mockResolvedValue(null);
      const onClose = vi.fn();

      const { rerender } = renderWithProviders(
        <SetBookTagsDialog open={true} books={books} availableTags={mockTags} onClose={onClose} />,
      );
      expect(screen.getAllByRole("checkbox")[0]).toHaveAttribute("data-indeterminate", "true");

      await createTagFromDialog();
      expect(api.createTag).toHaveBeenCalledWith("New Tag", "#F44336");

      rerender(
        <SetBookTagsDialog
          open={true}
          books={books}
          availableTags={[...mockTags, newTag]}
          onClose={onClose}
        />,
      );
      await waitFor(() => expect(screen.getAllByRole("checkbox")[2]).toBeChecked());

      await user.click(screen.getByRole("button", { name: /ok/i }));

      await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
      expect(api.setTagsForBooks).toHaveBeenCalledTimes(1);
      expect(api.setTagsForBooks).toHaveBeenCalledWith([
        { bookId: 10, tagIds: [1, 3] },
        { bookId: 11, tagIds: [3] },
      ]);
    });

    it("changes nothing when the create-tag dialog is cancelled", async () => {
      const onClose = vi.fn();

      renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, [])]}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );

      await clickNewTag();
      await user.type(screen.getByLabelText("Tag name"), "New Tag");
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByText("Create a Tag")).not.toBeInTheDocument());

      expect(api.createTag).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: /ok/i }));
      await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
      expect(api.setTagsForBooks).not.toHaveBeenCalled();
    });

    it("reports a failed creation, keeps what was typed and checks nothing", async () => {
      vi.mocked(api.createTag).mockRejectedValue(new Error("Duplicate"));
      const onClose = vi.fn();

      const { store } = renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, [])]}
          availableTags={mockTags}
          onClose={onClose}
        />,
      );

      await submitNewTag();

      await waitFor(() =>
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "tag", code: ErrorCode.other },
        ]),
      );
      expect(screen.getByLabelText("Tag name")).toHaveValue("New Tag");
      await cancelNewTag();
      await user.click(screen.getByRole("button", { name: /ok/i }));
      await waitFor(() => expect(onClose).toHaveBeenCalledWith("confirmed"));
      expect(api.setTagsForBooks).not.toHaveBeenCalled();
    });

    it("does not create a tag with a used name", async () => {
      const state = createBasePreloadedState();
      state.tag.tags = mockTags;
      renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, [])]}
          availableTags={mockTags}
          onClose={vi.fn()}
        />,
        { preloadedState: state },
      );

      await clickNewTag();
      await user.type(screen.getByLabelText("Tag name"), "Tag 1{Enter}");

      expect(screen.getByRole("alert")).toHaveTextContent("A tag with this name already exists.");
      expect(api.createTag).not.toHaveBeenCalled();
    });

    it("shows the create button when there are no tags", () => {
      renderWithProviders(
        <SetBookTagsDialog
          open={true}
          books={[bookWithTags(10, [])]}
          availableTags={[]}
          onClose={vi.fn()}
        />,
      );

      expect(screen.getByText(/No tags available/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "New tag" })).toBeInTheDocument();
    });
  });

  it("should untoggle an already selected tag", async () => {
    vi.mocked(api.setTagsForBooks).mockResolvedValue(null);

    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [1])]}
        availableTags={mockTags}
        onClose={vi.fn()}
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes[0]).toBeChecked();
    await user.click(checkboxes[0]); // Untoggle Tag 1

    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => {
      expect(api.setTagsForBooks).toHaveBeenCalledWith([{ bookId: 123, tagIds: [] }]);
    });
  });

  it("labels each checkbox with its row's name", () => {
    renderWithProviders(
      <SetBookTagsDialog
        open={true}
        books={[bookWithTags(123, [])]}
        availableTags={mockTags}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Tag 1" })).toBeInTheDocument();
  });
});
