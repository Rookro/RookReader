import { error } from "@tauri-apps/plugin-log";
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setSettings } from "../features/Settings/slice";
import { mockCurrentWebviewWindow } from "../test/mocks/tauri";
import { createBasePreloadedState, renderWithProviders } from "../test/utils";
import { useAppTheme } from "./useAppTheme";
import { useWindowBackground } from "./useWindowBackground";

function Painter() {
  useWindowBackground(useAppTheme().palette.background.paper);
  return null;
}

const { setBackgroundColor } = mockCurrentWebviewWindow;

describe("useWindowBackground", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("paints the window in the theme's paper color on mount", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.general.theme = "dark";

    renderWithProviders(<Painter />, { preloadedState });

    expect(setBackgroundColor).toHaveBeenLastCalledWith("#2f2f2f");
  });

  it("repaints when the theme setting changes, as when another window changed it", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.general.theme = "dark";
    const { store } = renderWithProviders(<Painter />, { preloadedState });

    act(() => {
      store.dispatch(
        setSettings({
          ...store.getState().settings,
          general: { ...store.getState().settings.general, theme: "light" },
        }),
      );
    });

    expect(setBackgroundColor).toHaveBeenLastCalledWith("#f6f6f6");
  });

  it("follows the OS theme under the system setting", () => {
    let dark = true;
    const listeners: Array<() => void> = [];
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        get matches() {
          return query.includes("dark") ? dark : false;
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, l: () => void) => listeners.push(l),
        removeEventListener: vi.fn(),
        addListener: (l: () => void) => listeners.push(l),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.general.theme = "system";
      renderWithProviders(<Painter />, { preloadedState });
      expect(setBackgroundColor).toHaveBeenLastCalledWith("#2f2f2f");

      act(() => {
        dark = false;
        for (const listener of listeners) {
          listener();
        }
      });

      expect(setBackgroundColor).toHaveBeenLastCalledWith("#f6f6f6");
    } finally {
      window.matchMedia = original;
    }
  });

  it("logs a failure instead of throwing", async () => {
    setBackgroundColor.mockRejectedValueOnce(new Error("denied"));

    renderWithProviders(<Painter />);

    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("denied")));
  });
});
