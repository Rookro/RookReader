import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useEffect, useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../test/utils";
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
  { enteredByKeyboard = false, extra }: { enteredByKeyboard?: boolean; extra?: ReactNode } = {},
) => {
  const state = createBasePreloadedState();
  state.view = { activeView: "bookshelf", enteredByKeyboard };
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
    expect(openSettingsWindow).toHaveBeenCalledWith("Settings", true);
  });

  it("throws outside its provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow();
  });
});
