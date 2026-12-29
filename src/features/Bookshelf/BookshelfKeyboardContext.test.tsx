import { IconButton } from "@mui/material";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useEffect, useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, type RootState, renderWithProviders } from "../../test/utils";
import { openSettingsWindow } from "../../utils/WindowOpener";
import {
  type BookshelfArea,
  type BookshelfKeyboardApi,
  BookshelfKeyboardProvider,
  useBookshelfKeyboard,
} from "./BookshelfKeyboardContext";

vi.mock("../../utils/WindowOpener", () => ({
  openSettingsWindow: vi.fn(() => Promise.resolve()),
}));

/** A fake area: a div with one button, registered under `area`. */
function Area({ area, onFocus }: { area: BookshelfArea; onFocus?: (index?: number) => void }) {
  const { registerArea } = useBookshelfKeyboard();
  const root = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      registerArea(area, {
        root: () => root.current,
        focus: (index) => {
          root.current?.querySelector("button")?.focus();
          onFocus?.(index);
        },
      }),
    [area, registerArea, onFocus],
  );
  return (
    <div ref={root}>
      <button type="button">{area}</button>
    </div>
  );
}

function Bare() {
  useBookshelfKeyboard();
  return null;
}

let api: BookshelfKeyboardApi | null = null;
function Probe() {
  api = useBookshelfKeyboard();
  return <span data-testid="in-use">{String(api.isKeyboardInUse)}</span>;
}

const renderAreas = (
  areas: BookshelfArea[],
  {
    enteredByKeyboard = false,
    extra,
    configure,
  }: {
    enteredByKeyboard?: boolean;
    extra?: ReactNode;
    configure?: (state: RootState) => void;
  } = {},
) => {
  const state = createBasePreloadedState();
  state.view = { ...state.view, activeView: "bookshelf", enteredByKeyboard };
  configure?.(state);
  return renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      {areas.map((area) => (
        <Area key={area} area={area} />
      ))}
      <button type="button">outside</button>
      <Probe />
      {extra}
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
};

const pressF6 = (shiftKey = false) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "F6", shiftKey });

describe("BookshelfKeyboardProvider", () => {
  it("F6 cycles leftPane → topBar → grid → leftPane and Shift+F6 back", () => {
    renderAreas(["leftPane", "topBar", "grid"]);
    screen.getByRole("button", { name: "leftPane" }).focus();

    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "topBar" }));
    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));
    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "leftPane" }));

    pressF6(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));
    pressF6(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "topBar" }));
  });

  it("F6 from outside every area goes to the grid, Shift+F6 to the top bar", () => {
    renderAreas(["leftPane", "topBar", "grid"]);
    screen.getByRole("button", { name: "outside" }).focus();
    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));

    screen.getByRole("button", { name: "outside" }).focus();
    pressF6(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "topBar" }));
  });

  it("F6 cycles through the action bar after the grid, and Shift+F6 back from the left pane", () => {
    renderAreas(["leftPane", "topBar", "grid", "actionBar"]);
    screen.getByRole("button", { name: "grid" }).focus();

    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "actionBar" }));
    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "leftPane" }));
    pressF6(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "actionBar" }));
  });

  it("with the action bar, F6 from outside still starts at the grid and Shift+F6 at the top bar", () => {
    renderAreas(["leftPane", "topBar", "grid", "actionBar"]);
    screen.getByRole("button", { name: "outside" }).focus();
    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));

    screen.getByRole("button", { name: "outside" }).focus();
    pressF6(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "topBar" }));
  });

  it("an unregistered area is skipped", () => {
    renderAreas(["leftPane", "grid"]);
    screen.getByRole("button", { name: "leftPane" }).focus();
    pressF6();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));
  });

  it("keyboard in use: a key turns it on, a pointer press off, and it starts from enteredByKeyboard", () => {
    renderAreas(["grid"], { enteredByKeyboard: true });
    expect(screen.getByTestId("in-use")).toHaveTextContent("true");

    fireEvent.pointerDown(document.body);
    expect(screen.getByTestId("in-use")).toHaveTextContent("false");

    fireEvent.keyDown(document.body, { key: "Shift" });
    expect(screen.getByTestId("in-use")).toHaveTextContent("false");

    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(screen.getByTestId("in-use")).toHaveTextContent("true");
  });

  it("keyboard in use: it is cleared when the bookshelf hides", () => {
    const state = createBasePreloadedState();
    state.view = { ...state.view, activeView: "bookshelf", enteredByKeyboard: true };
    const { rerender } = renderWithProviders(
      <BookshelfKeyboardProvider isActive>
        <Probe />
      </BookshelfKeyboardProvider>,
      { preloadedState: state },
    );
    expect(screen.getByTestId("in-use")).toHaveTextContent("true");

    rerender(
      <BookshelfKeyboardProvider isActive={false}>
        <Probe />
      </BookshelfKeyboardProvider>,
    );

    expect(screen.getByTestId("in-use")).toHaveTextContent("false");
  });

  it("onUserInput fires for a key, a pointer press and the wheel, not for a repeat or a lone Shift", () => {
    renderAreas(["grid"]);
    const listener = vi.fn();
    let unsubscribe = () => {};
    act(() => {
      unsubscribe = api?.onUserInput(listener) ?? unsubscribe;
    });

    fireEvent.keyDown(document.body, { key: "l", repeat: true });
    fireEvent.keyDown(document.body, { key: "Shift" });
    expect(listener).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    fireEvent.pointerDown(document.body);
    fireEvent.wheel(document.body);
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("requestGridFocus calls the grid registration's focus with the index", () => {
    const onFocus = vi.fn();
    renderAreas([], { extra: <Area area="grid" onFocus={onFocus} /> });
    act(() => api?.requestGridFocus(3));
    expect(onFocus).toHaveBeenCalledWith(3);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));
  });

  it("Esc from a control outside the grid returns to the grid", () => {
    renderAreas(["leftPane", "grid"]);
    screen.getByRole("button", { name: "leftPane" }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));
  });

  it("opens the settings window on Ctrl+, while active", () => {
    vi.mocked(openSettingsWindow).mockClear();
    renderAreas(["grid"]);
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    expect(openSettingsWindow).toHaveBeenCalledOnce();
    expect(openSettingsWindow).toHaveBeenCalledWith("Settings", true, "#fff");
  });

  describe("mouse buttons", () => {
    const withMouseBack = (state: RootState) => {
      state.settings.shortcuts.global = { toggleReaderBookshelf: ["MouseBack"] };
    };
    const mouseEvent = (type: string, button: number) =>
      new MouseEvent(type, { button, bubbles: true, cancelable: true });

    it("a bound MouseBack returns to the reader, not marked as entered from the keyboard", () => {
      const { store } = renderAreas(["grid"], { configure: withMouseBack });
      const press = mouseEvent("mousedown", 3);
      fireEvent(document.body, press);
      expect(press.defaultPrevented).toBe(true);
      expect(store.getState().view).toMatchObject({
        activeView: "reader",
        enteredByKeyboard: false,
      });
    });

    it("L returns to the reader, marked as entered from the keyboard", () => {
      const { store } = renderAreas(["grid"]);
      fireEvent.keyDown(document.body, { key: "l" });
      expect(store.getState().view).toMatchObject({
        activeView: "reader",
        enteredByKeyboard: true,
      });
    });

    it("an unbound button does nothing", () => {
      const { store } = renderAreas(["grid"]);
      const press = mouseEvent("mousedown", 3);
      fireEvent(document.body, press);
      expect(press.defaultPrevented).toBe(false);
      expect(store.getState().view.activeView).toBe("bookshelf");
    });

    it("acts before a component that prevents the default of the press", () => {
      const { store } = renderAreas(["grid"], {
        configure: withMouseBack,
        extra: (
          <button type="button" data-testid="blocker" onMouseDown={(e) => e.preventDefault()}>
            blocker
          </button>
        ),
      });
      fireEvent(screen.getByTestId("blocker"), mouseEvent("mousedown", 3));
      expect(store.getState().view.activeView).toBe("reader");
    });

    it("prevents a side button's mouseup and auxclick, and a handled middle's but not an unhandled one's", () => {
      renderAreas(["grid"], {
        configure: (state) => {
          state.settings.shortcuts.global = { openSettings: ["MouseMiddle"] };
        },
      });
      for (const type of ["mouseup", "auxclick"]) {
        expect(fireEvent(document.body, mouseEvent(type, 3))).toBe(false);
        expect(fireEvent(document.body, mouseEvent(type, 4))).toBe(false);
      }

      fireEvent(document.body, mouseEvent("mousedown", 1));
      expect(fireEvent(document.body, mouseEvent("mouseup", 1))).toBe(false);
      expect(fireEvent(document.body, mouseEvent("auxclick", 1))).toBe(false);
      // The mark is cleared by the auxclick.
      expect(fireEvent(document.body, mouseEvent("auxclick", 1))).toBe(true);
    });

    it("an unhandled MouseMiddle does not prevent its mouseup and auxclick", () => {
      renderAreas(["grid"], { configure: withMouseBack });
      fireEvent(document.body, mouseEvent("mousedown", 1));
      expect(fireEvent(document.body, mouseEvent("mouseup", 1))).toBe(true);
      expect(fireEvent(document.body, mouseEvent("auxclick", 1))).toBe(true);
    });

    it("a mouse-run openSettings passes byKeyboard false", () => {
      vi.mocked(openSettingsWindow).mockClear();
      renderAreas(["grid"], {
        configure: (state) => {
          state.settings.shortcuts.global = { openSettings: ["MouseForward"] };
        },
      });
      fireEvent(document.body, mouseEvent("mousedown", 4));
      expect(openSettingsWindow).toHaveBeenCalledWith("Settings", false, "#fff");
    });
  });

  // jsdom has no :focus-visible; claim it for this element.
  const claimFocusVisible = (target: HTMLElement) => {
    const matches = target.matches.bind(target);
    return vi
      .spyOn(target, "matches")
      .mockImplementation((selector: string) => selector === ":focus-visible" || matches(selector));
  };

  it.each([
    ["Enter", { key: "Enter" }],
    ["Space", { key: " " }],
  ])("%s on a keyboard-focused button is left to it, and acts after a click", (name, init) => {
    vi.mocked(openSettingsWindow).mockClear();
    renderAreas(["grid"], {
      configure: (state) => {
        state.settings.shortcuts.global = { openSettings: [name] };
      },
    });
    const target = screen.getByRole("button", { name: "outside" });
    claimFocusVisible(target);
    act(() => target.focus());
    fireEvent.keyDown(target, init);
    expect(openSettingsWindow).not.toHaveBeenCalled();

    fireEvent.pointerDown(target);
    fireEvent.keyDown(target, init);
    expect(openSettingsWindow).toHaveBeenCalledOnce();
  });

  it("clears MUI's keyboard highlight on a keyboard-focused button that is clicked", async () => {
    renderAreas(["grid"], {
      extra: <IconButton aria-label="action">x</IconButton>,
    });
    const button = screen.getByRole("button", { name: "action" });
    const native = button.matches.bind(button);
    const spy = claimFocusVisible(button);

    await act(async () => {
      button.focus();
    });
    expect(button).toHaveClass("Mui-focusVisible");

    spy.mockImplementation((selector) =>
      selector === ":focus-visible" ? false : native(selector),
    );
    await act(async () => {
      button.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
      button.focus();
    });
    expect(button).not.toHaveClass("Mui-focusVisible");
  });

  it("throws outside its provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow();
  });
});
