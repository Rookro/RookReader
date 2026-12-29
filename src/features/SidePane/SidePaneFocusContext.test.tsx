import { act, fireEvent, renderHook, screen } from "@testing-library/react";
import type React from "react";
import { useLayoutEffect } from "react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppSelector } from "../../store/store";
import {
  createBasePreloadedState,
  createTestStore,
  mockSettingsCommands,
  renderWithProviders,
} from "../../test/utils";
import { fullscreenChanged, setActiveView } from "../MainView/slice";
import type { FileNavigatorCommand } from "../Shortcuts/shortcuts";
import {
  type PanelFocusRequest,
  type SidePaneFocusApi,
  SidePaneFocusProvider,
  useRegisterSidePanel,
  useSidePaneFocus,
} from "./SidePaneFocusContext";
import { selectIsSidePaneHidden } from "./selectors";

interface ProbeProps {
  apiRef: { current: SidePaneFocusApi | null };
  focus: (request: PanelFocusRequest) => void;
  ready: boolean;
  commands?: Partial<Record<FileNavigatorCommand, () => void>>;
}

function Probe({ apiRef, focus, ready, commands }: ProbeProps) {
  const api = useSidePaneFocus();
  useLayoutEffect(() => {
    apiRef.current = api;
  });
  useRegisterSidePanel(focus, ready, commands);
  const isHidden = useAppSelector(selectIsSidePaneHidden);
  return (
    <>
      <div data-side-pane data-testid="pane" data-hidden={String(isHidden)}>
        <button type="button">pane</button>
      </div>
      <button type="button">outside</button>
      <div role="dialog">
        <button type="button">dialog</button>
      </div>
    </>
  );
}

const TAB_IDS = [0, 1, 2, 3];

const setup = ({
  ready = true,
  isHidden = false,
  isFullscreen = false,
  tabIndex = 0,
  tabIds = TAB_IDS,
  commands,
}: {
  ready?: boolean;
  isHidden?: boolean;
  isFullscreen?: boolean;
  tabIndex?: number;
  tabIds?: readonly number[];
  commands?: ProbeProps["commands"];
} = {}) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.layout.sidePane = { isHidden, tabIndex };
  preloadedState.reader.entries = ["1.jpg"];
  preloadedState.view.isFullscreen = isFullscreen;
  const apiRef: { current: SidePaneFocusApi | null } = { current: null };
  const focus = vi.fn<(request: PanelFocusRequest) => void>();
  const ui = (
    panelFocus: (request: PanelFocusRequest) => void,
    panelReady: boolean,
    key = "a",
    panelCommands = commands,
  ) => (
    <SidePaneFocusProvider tabIds={tabIds}>
      <Probe
        key={key}
        apiRef={apiRef}
        focus={panelFocus}
        ready={panelReady}
        commands={panelCommands}
      />
    </SidePaneFocusProvider>
  );
  const view = renderWithProviders(ui(focus, ready), { preloadedState, view: "reader" });
  const api = () => {
    if (!apiRef.current) {
      throw new Error("The probe did not render");
    }
    return apiRef.current;
  };
  return {
    ...view,
    api,
    focus,
    /** Re-renders the panel, as another panel when `key` changes. */
    rerenderPanel: (
      panelFocus: (request: PanelFocusRequest) => void,
      panelReady: boolean,
      key?: string,
      panelCommands?: ProbeProps["commands"],
    ) => view.rerender(ui(panelFocus, panelReady, key, panelCommands)),
  };
};

describe("SidePaneFocusProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("focuses the registered panel on its current row when entering a shown pane", () => {
    const { api, focus } = setup();

    act(() => api().enterPane());

    expect(focus).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith("current");
    expect(api().isKeyboardInPaneNow()).toBe(true);
    expect(api().isKeyboardInPane).toBe(true);
  });

  it("enterPane(false) focuses without the keyboard-in-pane state", () => {
    const { api, focus } = setup();

    act(() => api().enterPane(false));

    expect(focus).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith("current");
    expect(api().isKeyboardInPaneNow()).toBe(false);
    expect(api().isKeyboardInPane).toBe(false);
  });

  it("shows a hidden pane and focuses the panel only after it is shown", () => {
    const { api, focus, store } = setup({ isHidden: true });
    const hiddenAtFocus: (string | null)[] = [];
    focus.mockImplementation(() => {
      hiddenAtFocus.push(screen.getByTestId("pane").getAttribute("data-hidden"));
    });

    act(() => api().enterPane());

    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
    expect(focus).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith("current");
    expect(hiddenAtFocus).toEqual(["false"]);
  });

  it("waits for a panel that is not ready", () => {
    const { api, focus, rerenderPanel } = setup({ ready: false });

    act(() => api().enterPane());
    expect(focus).not.toHaveBeenCalled();

    rerenderPanel(focus, true);
    expect(focus).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith("current");
  });

  it("switches panels without focusing the old one", () => {
    const { api, focus, store, rerenderPanel } = setup({ tabIndex: 3 });

    act(() => api().switchPanel(1));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: false, tabIndex: 0 });
    expect(focus).not.toHaveBeenCalled();

    const nextFocus = vi.fn<(request: PanelFocusRequest) => void>();
    rerenderPanel(nextFocus, true, "b");
    expect(focus).not.toHaveBeenCalled();
    expect(nextFocus).toHaveBeenCalledOnce();
    expect(nextFocus).toHaveBeenCalledWith("current");
  });

  it("wraps backwards", () => {
    const { api, store } = setup({ tabIndex: 0 });

    act(() => api().switchPanel(-1));

    expect(store.getState().settings.layout.sidePane.tabIndex).toBe(3);
  });

  it.each([
    { from: 1, delta: 1, to: 3, what: "forwards over a tab that is not shown" },
    { from: 3, delta: -1, to: 1, what: "backwards over a tab that is not shown" },
    { from: 0, delta: -1, to: 3, what: "backwards from the first tab" },
    { from: 2, delta: 1, to: 1, what: "forwards from a tab that is not shown, as from the first" },
    {
      from: 2,
      delta: -1,
      to: 3,
      what: "backwards from a tab that is not shown, as from the first",
    },
  ] as const)("switches $what", ({ from, delta, to }) => {
    const { api, store } = setup({ tabIndex: from, tabIds: [0, 1, 3] });

    act(() => api().switchPanel(delta));

    expect(store.getState().settings.layout.sidePane.tabIndex).toBe(to);
  });

  it("recovers on the active row", () => {
    const { api, focus } = setup();

    act(() => api().recoverFocus());

    expect(focus).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith("active");
  });

  it("keeps a request that waits for the panel when it recovers", () => {
    const { api, focus, rerenderPanel } = setup({ ready: false });

    act(() => api().enterPane());
    act(() => api().recoverFocus());
    rerenderPanel(focus, true);

    expect(focus).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith("current");
  });

  it("sets the flag on a keydown inside the pane", () => {
    const { api } = setup();

    fireEvent.keyDown(screen.getByRole("button", { name: "pane" }), { key: "Tab" });

    expect(api().isKeyboardInPaneNow()).toBe(true);
    expect(api().isKeyboardInPane).toBe(true);
  });

  it("clears the flag and the pending request on pointerdown", () => {
    const { api, focus, rerenderPanel } = setup({ ready: false });

    act(() => api().enterPane());
    fireEvent.pointerDown(document.body);
    rerenderPanel(focus, true);

    expect(focus).not.toHaveBeenCalled();
    expect(api().isKeyboardInPaneNow()).toBe(false);
    expect(api().isKeyboardInPane).toBe(false);
  });

  it("keeps the flag when focus moves to the body or into a menu or dialog", () => {
    const { api } = setup();

    act(() => api().enterPane());
    act(() => screen.getByRole("button", { name: "dialog" }).focus());
    expect(api().isKeyboardInPaneNow()).toBe(true);

    fireEvent.focusIn(document.body);
    expect(api().isKeyboardInPaneNow()).toBe(true);
  });

  it("clears the flag when focus moves to an element outside the pane", () => {
    const { api } = setup();

    act(() => api().enterPane());
    act(() => screen.getByRole("button", { name: "outside" }).focus());

    expect(api().isKeyboardInPaneNow()).toBe(false);
    expect(api().isKeyboardInPane).toBe(false);
  });

  it("returns to the reader by blurring the focused pane element", () => {
    const { api } = setup();
    const paneButton = screen.getByRole("button", { name: "pane" });

    act(() => paneButton.focus());
    fireEvent.keyDown(paneButton, { key: "Tab" });
    expect(api().isKeyboardInPaneNow()).toBe(true);

    act(() => api().returnToReader());

    expect(document.activeElement).toBe(document.body);
    expect(api().isKeyboardInPaneNow()).toBe(false);
    expect(api().isKeyboardInPane).toBe(false);
  });

  it("forgets the keyboard state when the bookshelf is shown", () => {
    const { api, store } = setup();

    act(() => api().enterPane());
    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });

    expect(api().isKeyboardInPaneNow()).toBe(false);
    expect(api().isKeyboardInPane).toBe(false);
  });

  describe("in full screen", () => {
    it("opens the panel over the page to enter it, and closes it on the way back", () => {
      const { api, focus, store } = setup({ isFullscreen: true });
      expect(screen.getByTestId("pane")).toHaveAttribute("data-hidden", "true");

      act(() => api().enterPane());
      expect(store.getState().view.isOverlayPanelOpen).toBe(true);
      expect(focus).toHaveBeenCalledExactlyOnceWith("current");
      expect(api().isKeyboardInPaneNow()).toBe(true);

      act(() => api().returnToReader());
      expect(store.getState().view.isOverlayPanelOpen).toBe(false);
      expect(api().isKeyboardInPaneNow()).toBe(false);
      expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
    });

    it.each([true, false])(
      "takes the keyboard out of the pane when it starts there (pane hidden: %s)",
      (isHidden) => {
        const { api, store } = setup({ isHidden });
        const paneButton = screen.getByRole("button", { name: "pane" });
        act(() => paneButton.focus());
        fireEvent.keyDown(paneButton, { key: "F11" });
        expect(api().isKeyboardInPaneNow()).toBe(true);

        act(() => {
          store.dispatch(fullscreenChanged(true));
        });

        expect(document.activeElement).toBe(document.body);
        expect(api().isKeyboardInPaneNow()).toBe(false);
      },
    );
  });

  it("takes the keyboard out of the panel when full screen ends and the pane is hidden", () => {
    const { api, store } = setup({ isFullscreen: true, isHidden: true });
    act(() => api().enterPane());
    act(() => screen.getByRole("button", { name: "pane" }).focus());
    expect(api().isKeyboardInPaneNow()).toBe(true);

    act(() => {
      store.dispatch(fullscreenChanged(false));
    });

    expect(document.activeElement).toBe(document.body);
    expect(api().isKeyboardInPaneNow()).toBe(false);
  });

  it("leaves the pane shown in a window on the way back to the reader", () => {
    const { api, store } = setup();
    act(() => api().enterPane());
    act(() => api().returnToReader());
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
  });

  describe("panel commands", () => {
    it("runs a command the active panel registers", () => {
      const refresh = vi.fn();
      const { api } = setup({ commands: { fileNavigatorRefresh: refresh } });

      expect(api().hasPanelCommand("fileNavigatorRefresh")).toBe(true);
      act(() => api().runPanelCommand("fileNavigatorRefresh"));

      expect(refresh).toHaveBeenCalledOnce();
    });

    it("has no command on a panel that registers none", () => {
      const { api } = setup();

      expect(api().hasPanelCommand("fileNavigatorRefresh")).toBe(false);
      expect(() => api().runPanelCommand("fileNavigatorRefresh")).not.toThrow();
    });

    it("has no command the panel does not register", () => {
      const { api } = setup({ commands: { fileNavigatorRefresh: vi.fn() } });

      expect(api().hasPanelCommand("fileNavigatorHome")).toBe(false);
    });

    it("runs the latest handler after the panel re-renders", () => {
      const first = vi.fn();
      const second = vi.fn();
      const { api, focus, rerenderPanel } = setup({ commands: { fileNavigatorRefresh: first } });

      rerenderPanel(focus, true, "a", { fileNavigatorRefresh: second });
      act(() => api().runPanelCommand("fileNavigatorRefresh"));

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledOnce();
    });
  });

  it("throws outside the provider", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = createTestStore(createBasePreloadedState());
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );

    expect(() => renderHook(() => useSidePaneFocus(), { wrapper })).toThrow(
      "Side-pane focus hooks must be used inside SidePaneFocusProvider",
    );
    consoleSpy.mockRestore();
  });
});
