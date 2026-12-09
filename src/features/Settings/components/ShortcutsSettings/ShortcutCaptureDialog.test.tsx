import { getCurrentWindow } from "@tauri-apps/api/window";
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import type { ShortcutSettings } from "../../../../types/AppSettings";
import { resolveShortcuts, type ShortcutRef } from "../../../Shortcuts/shortcuts";
import { useSettingsWindowKeys } from "../../hooks/useSettingsWindowKeys";
import ShortcutCaptureDialog from "./ShortcutCaptureDialog";

const close = vi.fn(() => Promise.resolve());
const onSave = vi.fn();
const onCancel = vi.fn();

function Host({
  target,
  stored = {},
}: {
  target: ShortcutRef;
  stored?: Partial<ShortcutSettings>;
}) {
  useSettingsWindowKeys(vi.fn());
  return (
    <ShortcutCaptureDialog
      target={target}
      resolved={resolveShortcuts(stored)}
      onSave={onSave}
      onCancel={onCancel}
    />
  );
}

const open = (target: ShortcutRef, stored?: Partial<ShortcutSettings>) =>
  renderWithProviders(<Host target={target} stored={stored} />);

const region = () => screen.getByRole("group", { name: "Shortcut to record" });
const cancelButton = () => screen.getByRole("button", { name: "Cancel" });
const saveButton = () => screen.getByRole("button", { name: "Save" });
const areaGroup = () => screen.queryByRole("group", { name: "Where to click" });
const area = (name: "Whole area" | "Left half" | "Right half") =>
  screen.getByRole("button", { name });
const click = (button: 0 | 2, init: MouseEventInit = {}) =>
  fireEvent.mouseDown(region(), { button, ...init });
const BY_SIDE: Partial<ShortcutSettings> = {
  reader: {
    pageLeft: ["ArrowLeft", "MouseLeft@left"],
    pageRight: ["ArrowRight", "MouseLeft@right"],
    nextPage: ["Space", "PageDown", "ArrowDown"],
  },
};
const auxClick = (target: Element, button: number) =>
  fireEvent(target, new MouseEvent("auxclick", { button, bubbles: true, cancelable: true }));

describe("ShortcutCaptureDialog", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentWindow).mockReturnValue({
      close,
      onFocusChanged: vi.fn(() => Promise.resolve(() => {})),
    } as unknown as ReturnType<typeof getCurrentWindow>);
  });

  it("names the command and focuses the capture region", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    expect(
      screen.getByRole("dialog", { name: "Add a shortcut for Toggle bookmark" }),
    ).toBeVisible();
    expect(region()).toHaveFocus();
    expect(region().tagName).not.toBe("INPUT");
  });

  it("asks for a key, a click or a mouse button where clicks can be bound", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    expect(
      within(region()).getByText("Press a key, click here, or press a mouse button."),
    ).toBeInTheDocument();
  });

  it("asks for a key or a mouse button where only mouse buttons can be bound", () => {
    open({ scope: "global", command: "openSettings" });
    expect(within(region()).getByText("Press a key or a mouse button.")).toBeInTheDocument();
  });

  it("asks only for a key where mouse buttons cannot be bound", () => {
    open({ scope: "sidePane", command: "fileNavigatorHome" });
    expect(within(region()).getByText("Press a key.")).toBeInTheDocument();
  });

  it("moves focus to the buttons on a bare Tab without recording it", async () => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "j" });
    expect(within(region()).getByText("J")).toBeInTheDocument();

    await user.keyboard("{Tab}");
    expect(cancelButton()).toHaveFocus();
    await user.keyboard("{Tab}");
    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
    expect(within(region()).getByText("J")).toBeInTheDocument();
    expect(within(region()).queryByText("Tab")).not.toBeInTheDocument();
  });

  it("records a middle-button press on the region, prevents it there and moves focus to it", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    cancelButton().focus();
    const event = new MouseEvent("mousedown", { button: 1, bubbles: true, cancelable: true });
    // Whether each preventDefault() ran at a node: the window's listener prevents the middle
    // button anywhere, and the region's handler runs at a React container.
    const preventedAtNode: boolean[] = [];
    const preventDefault = event.preventDefault.bind(event);
    vi.spyOn(event, "preventDefault").mockImplementation(() => {
      preventedAtNode.push(event.currentTarget instanceof Node);
      preventDefault();
    });

    fireEvent(region(), event);

    expect(preventedAtNode).toEqual([false, true]);
    expect(within(region()).getByText("Middle button")).toBeInTheDocument();
    expect(region()).toHaveFocus();
  });

  it.each([
    { name: "the capture region", focused: () => region() },
    { name: "Cancel", focused: () => cancelButton() },
  ])("closes on a bare Esc on $name without closing the window", ({ focused }) => {
    open({ scope: "reader", command: "toggleBookmark" });
    const element = focused();
    element.focus();
    const notPrevented = fireEvent.keyDown(element, { key: "Escape" });
    expect(notPrevented).toBe(false);
    expect(onCancel).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  it.each([
    { name: "isComposing", init: { isComposing: true } },
    { name: "keyCode 229", init: { keyCode: 229 } },
  ])("stays open on Esc while composing ($name)", ({ init }) => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "Escape", ...init });
    expect(onCancel).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("records a modified Esc instead of closing", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "Escape", ctrlKey: true });
    expect(onCancel).not.toHaveBeenCalled();
    expect(within(region()).getByText("Ctrl+Esc")).toBeInTheDocument();
  });

  it("disables Save for a key the command already has", () => {
    open({ scope: "reader", command: "nextPage" });
    fireEvent.keyDown(region(), { key: "PageDown" });
    expect(screen.getByText("This is already a shortcut for this command.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("saves a free key with one patch", async () => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "j" });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ reader: { toggleBookmark: ["B", "J"] } });
  });

  it("names the one command that holds the key and moves it", async () => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "F6" });
    expect(screen.getByText(/Everywhere: Next area/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Move" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({
      global: { nextArea: [] },
      reader: { toggleBookmark: ["B", "F6"] },
    });
  });

  it("names a page command's holder under Page turning", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "PageDown" });
    expect(screen.getByText(/Page turning: Next page/)).toBeInTheDocument();
  });

  it("names every command that holds the key and moves it from all of them", async () => {
    open(
      { scope: "global", command: "openSettings" },
      { reader: { toggleBookmark: ["J"] }, sidePane: { fileNavigatorHome: ["J"] } },
    );
    fireEvent.keyDown(region(), { key: "j" });
    expect(screen.getByText(/Reader: Toggle bookmark/)).toBeInTheDocument();
    expect(screen.getByText(/Side pane: Home folder \(File Navigator\)/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Move" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({
      reader: { toggleBookmark: [] },
      sidePane: { fileNavigatorHome: null },
      global: { openSettings: ["Ctrl+,", "J"] },
    });
  });

  it("announces the notes in a live region that is there before any input", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    const notes = screen.getByRole("status");
    expect(notes).toHaveAttribute("aria-live", "polite");
    expect(notes).toBeEmptyDOMElement();

    fireEvent.keyDown(region(), { key: "F6" });
    expect(within(notes).getByText(/Used by/)).toBeInTheDocument();
  });

  it("replaces the recorded key with the next one", () => {
    open({ scope: "reader", command: "toggleBookmark" });
    fireEvent.keyDown(region(), { key: "F6" });
    fireEvent.keyDown(region(), { key: "j" });
    expect(within(region()).queryByText("F6")).not.toBeInTheDocument();
    expect(within(region()).getByText("J")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("warns about a key a focused list owns", () => {
    open({ scope: "sidePane", command: "fileNavigatorHome" });
    fireEvent.keyDown(region(), { key: "ArrowDown", shiftKey: true });
    expect(screen.getByText(/keeps its own action for this input/)).toBeInTheDocument();
  });

  it("prevents the mouse buttons' defaults anywhere while open", () => {
    const { unmount } = open({ scope: "reader", command: "toggleBookmark" });
    expect(fireEvent.mouseDown(document.body, { button: 1 })).toBe(false);
    expect(fireEvent.mouseDown(document.body, { button: 3 })).toBe(true);
    for (const button of [1, 3, 4]) {
      expect(fireEvent.mouseUp(document.body, { button })).toBe(false);
      expect(auxClick(document.body, button)).toBe(false);
    }
    expect(fireEvent.mouseUp(document.body, { button: 0 })).toBe(true);

    unmount();
    expect(fireEvent.mouseDown(document.body, { button: 1 })).toBe(true);
    expect(fireEvent.mouseUp(document.body, { button: 3 })).toBe(true);
  });

  it("shows a note for a mouse button in a scope without mouse buttons and keeps the key", () => {
    open({ scope: "sidePane", command: "fileNavigatorHome" });
    fireEvent.keyDown(region(), { key: "j" });
    const notPrevented = fireEvent.mouseDown(region(), { button: 3 });
    expect(notPrevented).toBe(false);
    expect(
      screen.getByText("Mouse buttons can be used only for Reader and Everywhere commands."),
    ).toBeInTheDocument();
    expect(within(region()).getByText("J")).toBeInTheDocument();
  });
  describe("clicks", () => {
    it("records a click, offers its half and keeps the half for the next click", async () => {
      open({ scope: "reader", command: "toggleBookmark" }, BY_SIDE);
      expect(areaGroup()).not.toBeInTheDocument();

      click(0);
      expect(within(region()).getByText("Left click")).toBeInTheDocument();
      expect(areaGroup()).toBeInTheDocument();
      expect(area("Whole area")).toHaveAttribute("aria-pressed", "true");
      expect(
        screen.getByText(
          "Used by Page turning: Turn page left and Page turning: Turn page right. Move takes it from them.",
        ),
      ).toBeInTheDocument();

      await user.click(area("Left half"));
      expect(within(region()).getByText("Left click (left half)")).toBeInTheDocument();
      expect(
        screen.getByText("Used by Page turning: Turn page left. Move takes it from them."),
      ).toBeInTheDocument();

      click(2);
      expect(within(region()).getByText("Right click (left half)")).toBeInTheDocument();

      await user.click(area("Left half"));
      expect(area("Left half")).toHaveAttribute("aria-pressed", "true");
      expect(within(region()).getByText("Right click (left half)")).toBeInTheDocument();
    });

    it("hides the half after a key and starts the next click at the whole area", async () => {
      open({ scope: "reader", command: "toggleBookmark" });
      click(0);
      await user.click(area("Left half"));

      fireEvent.keyDown(region(), { key: "j" });
      expect(areaGroup()).not.toBeInTheDocument();
      expect(within(region()).getByText("J")).toBeInTheDocument();

      click(0);
      expect(area("Whole area")).toHaveAttribute("aria-pressed", "true");
      expect(within(region()).getByText("Left click")).toBeInTheDocument();
    });

    it("records nothing from clicks on Save, Cancel or the half toggle", async () => {
      open({ scope: "reader", command: "toggleBookmark" });
      click(2, { ctrlKey: true });

      await user.click(area("Whole area"));
      await user.click(cancelButton());
      await user.click(saveButton());
      expect(within(region()).getByText("Ctrl+Right click")).toBeInTheDocument();
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        reader: { toggleBookmark: ["B", "Ctrl+MouseRight"] },
      });
    });

    it("replaces the command's half and moves the other half from its holder", async () => {
      open({ scope: "reader", command: "pageLeft" }, BY_SIDE);
      click(0);
      expect(
        screen.getByText("Replaces Left click (left half) on this command."),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Used by Page turning: Turn page right. Move takes it from them."),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Move" }));
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        reader: { pageLeft: ["ArrowLeft", "MouseLeft"], pageRight: null },
      });
    });

    it("lets a click the command already has switch to a half", async () => {
      open({ scope: "reader", command: "nextPage" });
      click(0);
      expect(screen.getByText("This is already a shortcut for this command.")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();

      await user.click(area("Left half"));
      expect(within(region()).getByText("Left click (left half)")).toBeInTheDocument();
      expect(saveButton()).toBeEnabled();
    });

    it("replaces both halves with the whole-area click", async () => {
      open(
        { scope: "reader", command: "toggleLoupe" },
        {
          reader: {
            nextPage: ["Space", "PageDown", "ArrowDown"],
            toggleLoupe: ["MouseMiddle", "MouseLeft@left", "MouseLeft@right"],
          },
        },
      );
      click(0);
      expect(
        screen.getByText(
          "Replaces Left click (left half) and Left click (right half) on this command.",
        ),
      ).toBeInTheDocument();

      await user.click(saveButton());
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        reader: { toggleLoupe: ["MouseMiddle", "MouseLeft"] },
      });
    });

    it("only focuses the region on a left click where clicks cannot be bound", async () => {
      open({ scope: "global", command: "openSettings" });
      cancelButton().focus();

      await user.click(region());
      expect(region()).toHaveFocus();
      expect(within(region()).getByText("Press a key or a mouse button.")).toBeInTheDocument();
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      expect(areaGroup()).not.toBeInTheDocument();

      fireEvent.mouseDown(region(), { button: 1 });
      expect(within(region()).getByText("Middle button")).toBeInTheDocument();
    });

    it("shows a note for a right click where clicks cannot be bound", () => {
      open({ scope: "global", command: "openSettings" });
      click(2);
      expect(screen.getByText("Clicks can be used only for Reader commands.")).toBeInTheDocument();
      expect(within(region()).getByText("Press a key or a mouse button.")).toBeInTheDocument();
    });
  });
});
