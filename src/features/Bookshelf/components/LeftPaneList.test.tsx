import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, type RootState, renderWithProviders } from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import LeftPaneList, { type LeftPaneListHandle, type LeftPaneRow } from "./LeftPaneList";

const rows: LeftPaneRow<number>[] = [
  { key: 1, name: "One", icon: null },
  { key: 2, name: "Two", icon: null },
  { key: 3, name: "Three", icon: null },
];

const renderList = (
  props: Partial<Parameters<typeof LeftPaneList<number>>[0]> = {},
  configure?: (state: RootState) => void,
) => {
  const ref = createRef<LeftPaneListHandle>();
  const onChoose = vi.fn();
  const state = createBasePreloadedState();
  state.view = { ...state.view, activeView: "bookshelf", enteredByKeyboard: true };
  configure?.(state);
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <LeftPaneList
        ref={ref}
        label="Things"
        rows={rows}
        currentKey={2}
        onChoose={onChoose}
        {...props}
      />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return { ...utils, ref, onChoose, user: userEvent.setup() };
};
const listbox = () => screen.getByRole("listbox", { name: "Things" });
const activeRow = () => {
  const id = listbox().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id) : null;
};

describe("LeftPaneList", () => {
  it("is a listbox of options with the chosen row selected", () => {
    renderList();
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["One", "Two", "Three"]);
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    expect(options[0]).toHaveAttribute("aria-selected", "false");
    expect(options[0]).toHaveAttribute("tabindex", "-1");
  });

  it("focusList('current') lands on the chosen row; ArrowDown + Enter chooses the next one", () => {
    const { ref, onChoose } = renderList();
    act(() => {
      ref.current?.focusList("current");
    });
    expect(document.activeElement).toBe(listbox());
    expect(activeRow()).toHaveTextContent("Two");

    fireEvent.keyDown(listbox(), { key: "ArrowDown" });
    fireEvent.keyDown(listbox(), { key: "Enter" });
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(3);
    expect(document.activeElement).toBe(listbox());
  });

  it("Space chooses the active row", () => {
    const { ref, onChoose } = renderList();
    act(() => {
      ref.current?.focusList("first");
    });
    fireEvent.keyDown(listbox(), { key: " " });
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("a click on a row chooses it, focuses the list and makes the row active", async () => {
    const { onChoose, user } = renderList();
    await user.click(screen.getByText("Three"));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(3);
    expect(document.activeElement).toBe(listbox());
    expect(activeRow()).toHaveTextContent("Three");
  });

  it("the keyboard's active row shows its tooltip beside the row", async () => {
    const { ref } = renderList();
    act(() => {
      ref.current?.focusList("current");
    });
    fireEvent.keyDown(listbox(), { key: "ArrowDown" });
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Three");
  });

  it("the menu key opens the active row's menu at the row", () => {
    const onOpenMenu = vi.fn();
    const { ref } = renderList({ onOpenMenu });
    act(() => {
      ref.current?.focusList("current");
    });
    fireEvent.keyDown(listbox(), { key: "ContextMenu" });
    expect(onOpenMenu).toHaveBeenCalledExactlyOnceWith(2, activeRow());
  });

  it("a right-click reports the row", () => {
    const onRowContextMenu = vi.fn();
    renderList({ onRowContextMenu });
    fireEvent.contextMenu(screen.getByText("One"));
    expect(onRowContextMenu).toHaveBeenCalledWith(1, expect.anything());
  });

  it("renders nothing without rows, so it is not a Tab stop", () => {
    const { ref } = renderList({ rows: [] });
    expect(screen.queryByRole("listbox")).toBeNull();
    let focused = true;
    act(() => {
      focused = ref.current?.focusList("current") ?? true;
    });
    expect(focused).toBe(false);
  });
});

describe("LeftPaneList mouse buttons", () => {
  const press = (target: Element, button: number) => {
    const event = new MouseEvent("mousedown", { button, bubbles: true, cancelable: true });
    fireEvent(target, event);
    return event;
  };

  it("a bound MouseBack over a row runs its global command", () => {
    const { store } = renderList({}, (state) => {
      state.settings.shortcuts.global = { toggleReaderBookshelf: ["MouseBack"] };
    });
    press(screen.getAllByRole("option")[0], 3);
    expect(store.getState().view.activeView).toBe("reader");
  });

  // jsdom moves no focus on mousedown, so the prevented default is what keeps the row unfocused.
  it("an unbound MouseMiddle over a row has its default prevented, so it cannot focus the row", () => {
    renderList();
    expect(press(screen.getAllByRole("option")[0], 1).defaultPrevented).toBe(true);
  });
});
