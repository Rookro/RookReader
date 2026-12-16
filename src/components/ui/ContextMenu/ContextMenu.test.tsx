import { createTheme, MenuItem } from "@mui/material";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ContextMenu from "./ContextMenu";
import type { ContextMenuAnchor } from "./useContextMenuAnchor";

function Harness({ anchor }: { anchor: ContextMenuAnchor | null }) {
  return (
    <>
      <button type="button">Outside</button>
      <ContextMenu anchor={anchor} onClose={vi.fn()}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>
    </>
  );
}

const focusBackground = createTheme().palette.action.focus;

function backgroundOf(name: string) {
  return getComputedStyle(screen.getByRole("menuitem", { name })).backgroundColor;
}

function TwoItems({ anchor }: { anchor: ContextMenuAnchor | null }) {
  return (
    <ContextMenu anchor={anchor} onClose={vi.fn()}>
      <MenuItem>First</MenuItem>
      <MenuItem>Second</MenuItem>
    </ContextMenu>
  );
}

describe("ContextMenu", () => {
  const user = userEvent.setup();

  it("renders nothing while the anchor is null", () => {
    render(
      <ContextMenu anchor={null} onClose={vi.fn()}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens at the anchor position", () => {
    render(
      <ContextMenu anchor={{ mouseX: 40, mouseY: 30 }} onClose={vi.fn()}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );

    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByText("Item")).toBeInTheDocument();
    // MUI positions the paper from the anchorPosition it was given.
    const paper = screen.getByRole("menu").closest(".MuiPaper-root") as HTMLElement;
    expect(paper.style.top).toBe("30px");
    expect(paper.style.left).toBe("40px");
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1 }} onClose={onClose}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("passes the close reason", async () => {
    const onClose = vi.fn();
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1 }} onClose={onClose}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledWith("escapeKeyDown");
  });

  it("closes when the open menu is right-clicked, swallowing the native menu", () => {
    const onClose = vi.fn();
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1 }} onClose={onClose}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );

    const menu = screen.getByRole("menu");
    fireEvent.mouseDown(menu, { button: 2 });
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    vi.spyOn(event, "preventDefault");
    vi.spyOn(event, "stopPropagation");
    fireEvent(menu, event);

    expect(onClose).toHaveBeenCalledWith("contextMenu");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("stays open on a contextmenu sent from the keyboard, swallowing it", () => {
    const onClose = vi.fn();
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1 }} onClose={onClose}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 });
    vi.spyOn(event, "preventDefault");
    vi.spyOn(event, "stopPropagation");
    fireEvent(screen.getByRole("menu"), event);

    expect(onClose).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("stays open on a WebKitGTK keyboard contextmenu that reports button 2 without a right press", () => {
    const onClose = vi.fn();
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1, fromKeyboard: true }} onClose={onClose}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    vi.spyOn(event, "preventDefault");
    vi.spyOn(event, "stopPropagation");
    fireEvent(screen.getByRole("menu"), event);

    expect(onClose).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("stays open when Menu key follows an earlier right press (WebKitGTK)", () => {
    const onClose = vi.fn();
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1, fromKeyboard: true }} onClose={onClose}>
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );
    const menu = screen.getByRole("menu");

    fireEvent.mouseDown(menu, { button: 2 });
    fireEvent.keyDown(menu, { key: "ContextMenu" });
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    fireEvent(menu, event);

    expect(onClose).not.toHaveBeenCalled();
  });

  it("restores focus after a mouse anchor but not after a keyboard anchor", async () => {
    const { rerender } = render(<Harness anchor={null} />);
    const outside = screen.getByRole("button", { name: "Outside" });

    outside.focus();
    rerender(<Harness anchor={{ mouseX: 1, mouseY: 1 }} />);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    rerender(<Harness anchor={null} />);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(outside).toHaveFocus();

    outside.focus();
    rerender(<Harness anchor={{ mouseX: 1, mouseY: 1, fromKeyboard: true }} />);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    rerender(<Harness anchor={null} />);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(outside).not.toHaveFocus();
  });

  // jsdom's own :focus-visible heuristic also highlights an item reached with an arrow key, so only
  // the single-item test, where focus does not move, pins ContextMenu's :focus rule.
  it("highlights the focused item of a menu opened from the keyboard", async () => {
    render(<TwoItems anchor={{ mouseX: 1, mouseY: 1, fromKeyboard: true }} />);

    expect(screen.getByRole("menuitem", { name: "First" })).toHaveFocus();
    expect(backgroundOf("First")).toBe(focusBackground);

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Second" })).toHaveFocus();
    expect(backgroundOf("Second")).toBe(focusBackground);
    expect(backgroundOf("First")).not.toBe(focusBackground);
  });

  it("highlights the focused item of a mouse-opened menu only once a key is pressed", async () => {
    fireEvent.mouseDown(document.body);
    render(<TwoItems anchor={{ mouseX: 1, mouseY: 1 }} />);

    expect(screen.getByRole("menuitem", { name: "First" })).toHaveFocus();
    expect(backgroundOf("First")).not.toBe(focusBackground);

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Second" })).toHaveFocus();
    expect(backgroundOf("Second")).toBe(focusBackground);
    expect(backgroundOf("First")).not.toBe(focusBackground);
  });

  it("highlights the only item of a mouse-opened menu once a key is pressed", async () => {
    // The mouse press that opened the menu; without it, jsdom's :focus-visible heuristic
    // matches the item focused on mount when this test runs alone.
    fireEvent.mouseDown(document.body);
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1 }} onClose={vi.fn()}>
        <MenuItem>Only</MenuItem>
      </ContextMenu>,
    );

    expect(screen.getByRole("menuitem", { name: "Only" })).toHaveFocus();
    expect(backgroundOf("Only")).not.toBe(focusBackground);

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Only" })).toHaveFocus();
    expect(backgroundOf("Only")).toBe(focusBackground);
  });

  it("forgets the keyboard when the menu is opened again with the mouse", async () => {
    fireEvent.mouseDown(document.body);
    const { rerender } = render(<TwoItems anchor={{ mouseX: 1, mouseY: 1 }} />);
    await user.keyboard("{ArrowDown}");
    expect(backgroundOf("Second")).toBe(focusBackground);

    rerender(<TwoItems anchor={null} />);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    fireEvent.mouseDown(document.body);
    rerender(<TwoItems anchor={{ mouseX: 1, mouseY: 1 }} />);
    expect(screen.getByRole("menuitem", { name: "First" })).toHaveFocus();
    expect(backgroundOf("First")).not.toBe(focusBackground);
  });

  it("passes other Menu props through", () => {
    render(
      <ContextMenu anchor={{ mouseX: 1, mouseY: 1 }} onClose={vi.fn()} data-testid="custom-menu">
        <MenuItem>Item</MenuItem>
      </ContextMenu>,
    );
    expect(screen.getByTestId("custom-menu")).toBeInTheDocument();
  });
});
