import { Dialog } from "@mui/material";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { suppressNativeContextMenu } from "./nativeContextMenu";

suppressNativeContextMenu(document);

/** Right-clicks the element; true when the browser would show its own menu. */
const showsNativeMenu = (element: Element) =>
  element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));

describe("suppressNativeContextMenu", () => {
  it.each([
    ["an input without a type", <input key="0" />],
    ["a text input", <input key="0" type="text" />],
    ["a search input", <input key="0" type="search" />],
    ["a read-only input", <input key="0" readOnly />],
    ["a text area", <textarea key="0" />],
  ])("leaves the edit menu of %s", (_name, field) => {
    const { container } = render(field);

    expect(showsNativeMenu(container.firstElementChild as Element)).toBe(true);
  });

  it.each([
    ["a div", <div key="0" />],
    ["a button", <button key="0" type="button" />],
    ["a checkbox", <input key="0" type="checkbox" />],
    ["a slider", <input key="0" type="range" />],
  ])("suppresses the browser's menu on %s", (_name, element) => {
    const { container } = render(element);

    expect(showsNativeMenu(container.firstElementChild as Element)).toBe(false);
  });

  // React hands a dialog's events to the component that renders it, wherever the dialog is shown.
  it("leaves the edit menu of a field inside a part with a context menu of its own", () => {
    const openMenu = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: stands for a row or a card
      <div onContextMenu={openMenu}>
        <span data-testid="row" />
        <input data-testid="inline-field" />
        <Dialog open>
          <input data-testid="dialog-field" />
        </Dialog>
      </div>,
    );

    expect(showsNativeMenu(screen.getByTestId("inline-field"))).toBe(true);
    expect(showsNativeMenu(screen.getByTestId("dialog-field"))).toBe(true);
    expect(openMenu).not.toHaveBeenCalled();

    expect(showsNativeMenu(screen.getByTestId("row"))).toBe(false);
    expect(openMenu).toHaveBeenCalledTimes(1);
  });

  // The reader's right-click actions ignore an event that is already prevented.
  it("lets the parts of the app see any other right-click before preventing it", () => {
    let arrivedPrevented: boolean | null = null;
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: stands for the page area
      <div
        data-testid="page"
        onContextMenu={(e) => {
          arrivedPrevented = e.defaultPrevented;
        }}
      />,
    );

    expect(showsNativeMenu(screen.getByTestId("page"))).toBe(false);
    expect(arrivedPrevented).toBe(false);
  });
});
