import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/utils";
import {
  LIST_NAVIGATION_KEYS,
  type ListKeyboardNavigation,
  type ListKeyboardNavigationOptions,
  useListKeyboardNavigation,
} from "./useListKeyboardNavigation";

type Options = ListKeyboardNavigationOptions<string>;

interface HarnessProps extends Options {
  navRef: { current: ListKeyboardNavigation<string> | null };
}

function Harness({ navRef, ...options }: HarnessProps) {
  const nav = useListKeyboardNavigation(options);
  useLayoutEffect(() => {
    navRef.current = nav;
  });
  return (
    <ul {...nav.listProps}>
      {options.rowKeys.map((key, i) => (
        <li key={key} id={nav.rowId(i)} tabIndex={-1}>
          {key}
          {i === 0 && createPortal(<button type="button">menu</button>, document.body)}
        </li>
      ))}
    </ul>
  );
}

const setup = (overrides: Partial<Options> = {}) => {
  const navRef: HarnessProps["navRef"] = { current: null };
  let props: Options = {
    rowKeys: ["a", "b", "c"],
    currentKey: null,
    label: "Rows",
    scrollToIndex: vi.fn(),
    pageSize: () => 3,
    onOpen: vi.fn(),
    onBecameEmpty: vi.fn(),
    isKeyboardInUse: true,
    ...overrides,
  };
  let commits = 0;
  const onRender = () => {
    commits += 1;
  };
  const harness = () => (
    <Profiler id="list" onRender={onRender}>
      <Harness navRef={navRef} {...props} />
    </Profiler>
  );
  const utils = renderWithProviders(harness());
  const nav = () => {
    if (!navRef.current) throw new Error("not rendered");
    return navRef.current;
  };
  const rerender = (next: Partial<Options>) => {
    props = { ...props, ...next };
    utils.rerender(harness());
  };
  return {
    ul: screen.getByRole("listbox"),
    nav,
    rerender,
    props: () => props,
    user: userEvent.setup(),
    /** How many times the list has committed. */
    commits: () => commits,
  };
};

const tenRows = Array.from({ length: 10 }, (_, i) => `r${i}`);

describe("useListKeyboardNavigation", () => {
  it("handles exactly the pinned key set", () => {
    expect([...LIST_NAVIGATION_KEYS].sort()).toEqual([
      " ",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ContextMenu",
      "End",
      "Enter",
      "F10",
      "Home",
      "PageDown",
      "PageUp",
    ]);
  });

  it("labels the listbox and gives rows ids from the list id", () => {
    const { ul, nav } = setup();
    expect(ul).toHaveAttribute("tabindex", "0");
    expect(ul).toHaveAttribute("aria-label", "Rows");
    expect(ul.id).toBe(nav().listProps.id);
    expect(nav().rowId(2)).toBe(`${ul.id}-row-2`);
  });

  it("moves down and up and stops at the ends", async () => {
    const { ul, nav, props, user } = setup();
    act(() => ul.focus());
    expect(nav().activeKey).toBe("a");

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(nav().activeKey).toBe("c");
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(2);

    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(nav().activeKey).toBe("a");
    expect(nav().activeIndex).toBe(0);
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(0);
  });

  it("goes to the first and last row with Home and End", async () => {
    const { ul, nav, props, user } = setup();
    act(() => ul.focus());

    await user.keyboard("{End}");
    expect(nav().activeKey).toBe("c");
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(2);

    await user.keyboard("{Home}");
    expect(nav().activeKey).toBe("a");
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(0);
  });

  it("moves by pageSize with PageDown and PageUp", async () => {
    const { ul, nav, user } = setup({ rowKeys: tenRows });
    act(() => ul.focus());
    act(() => nav().focusList("first"));

    await user.keyboard("{PageDown}");
    expect(nav().activeIndex).toBe(3);

    await user.keyboard("{PageUp}");
    expect(nav().activeIndex).toBe(0);

    await user.keyboard("{PageDown}{PageDown}{PageDown}{PageDown}");
    expect(nav().activeIndex).toBe(9);
  });

  it("goes to the first row with PageDown or PageUp when no row is active", async () => {
    // Rows that arrive while the list has focus.
    const { ul, nav, rerender, user } = setup({ rowKeys: [] });
    act(() => ul.focus());
    rerender({ rowKeys: tenRows });

    await user.keyboard("{PageDown}");
    expect(nav().activeIndex).toBe(0);

    rerender({ rowKeys: [] });
    rerender({ rowKeys: tenRows });
    act(() => ul.focus());
    await user.keyboard("{PageUp}");
    expect(nav().activeIndex).toBe(0);
  });

  it("opens the active row with Enter", async () => {
    const { ul, props, user } = setup();
    act(() => ul.focus());

    await user.keyboard("{ArrowDown}{Enter}");
    expect(props().onOpen).toHaveBeenCalledExactlyOnceWith("b", 1);
  });

  it("prevents Space without opening", async () => {
    const { ul, nav, props, user } = setup();
    act(() => ul.focus());
    await user.keyboard("{ArrowDown}");

    expect(fireEvent.keyDown(ul, { key: " " })).toBe(false);
    expect(props().onOpen).not.toHaveBeenCalled();
    expect(nav().activeKey).toBe("b");
  });

  it("activateOnSpace opens the active row with Space", async () => {
    const { ul, props, user } = setup({ activateOnSpace: true });
    act(() => ul.focus());
    await user.keyboard("{ArrowDown}");

    expect(fireEvent.keyDown(ul, { key: " " })).toBe(false);
    expect(props().onOpen).toHaveBeenCalledExactlyOnceWith("b", 1);
  });

  it("without the new options, Space does nothing", async () => {
    const { ul, props, user } = setup();
    act(() => ul.focus());
    await user.keyboard("{ArrowDown}");
    fireEvent.keyDown(ul, { key: " " });
    expect(props().onOpen).not.toHaveBeenCalled();
  });

  it("a held Enter, Space or menu key acts once", async () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, props, user } = setup({ activateOnSpace: true, onOpenMenu });
    act(() => ul.focus());
    await user.keyboard("{ArrowDown}");

    for (const init of [
      { key: "Enter" },
      { key: " " },
      { key: "ContextMenu" },
      { key: "F10", shiftKey: true },
    ]) {
      expect(fireEvent.keyDown(ul, { ...init, repeat: true })).toBe(false);
    }
    expect(props().onOpen).not.toHaveBeenCalled();
    expect(onOpenMenu).not.toHaveBeenCalled();

    fireEvent.keyDown(ul, { key: "ArrowDown", repeat: true });
    expect(nav().activeKey).toBe("c");
  });

  it("calls onEnterRow and onLeave only when given", async () => {
    const { ul, rerender, user } = setup();
    act(() => ul.focus());
    await user.keyboard("{ArrowDown}");

    expect(fireEvent.keyDown(ul, { key: "ArrowRight" })).toBe(true);
    expect(fireEvent.keyDown(ul, { key: "ArrowLeft" })).toBe(true);

    const onEnterRow = vi.fn();
    const onLeave = vi.fn();
    rerender({ onEnterRow, onLeave });

    expect(fireEvent.keyDown(ul, { key: "ArrowRight" })).toBe(false);
    expect(onEnterRow).toHaveBeenCalledExactlyOnceWith("b", 1);
    expect(fireEvent.keyDown(ul, { key: "ArrowLeft" })).toBe(false);
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("opens the active row's menu with the context-menu key, at the row", async () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, user } = setup({ onOpenMenu });
    act(() => nav().focusList("first"));
    await user.keyboard("{ArrowDown}");

    const notPrevented = fireEvent.keyDown(ul, { key: "ContextMenu" });

    expect(onOpenMenu).toHaveBeenCalledExactlyOnceWith(
      "b",
      document.getElementById(nav().rowId(1)),
    );
    expect(notPrevented).toBe(false);
  });

  it("opens it with Shift+F10 but not with F10 alone", () => {
    const onOpenMenu = vi.fn();
    const { ul, nav } = setup({ onOpenMenu });
    act(() => nav().focusList("first"));

    expect(fireEvent.keyDown(ul, { key: "F10" })).toBe(true);
    expect(onOpenMenu).not.toHaveBeenCalled();

    expect(fireEvent.keyDown(ul, { key: "F10", shiftKey: true })).toBe(false);
    expect(onOpenMenu).toHaveBeenCalledExactlyOnceWith(
      "a",
      document.getElementById(nav().rowId(0)),
    );
  });

  it("leaves the context-menu keys alone without onOpenMenu", () => {
    const { ul, nav } = setup();
    act(() => nav().focusList("first"));

    expect(fireEvent.keyDown(ul, { key: "ContextMenu" })).toBe(true);
  });

  it("waits until a scrolled-out row is rendered before opening its menu", async () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, props, user } = setup({ rowKeys: tenRows, onOpenMenu });
    act(() => nav().focusList({ rowKey: "r0" }));
    await user.keyboard("{End}");
    const r = { startIndex: 0, stopIndex: 3 };
    act(() => nav().onRowsRendered(r, r));
    const row = screen.getByText("r9");
    const id = row.id;
    row.removeAttribute("id");

    fireEvent.keyDown(ul, { key: "ContextMenu" });
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(9);
    expect(onOpenMenu).not.toHaveBeenCalled();

    row.id = id;
    const shown = { startIndex: 6, stopIndex: 9 };
    act(() => nav().onRowsRendered(shown, shown));
    expect(onOpenMenu).toHaveBeenCalledExactlyOnceWith("r9", row);
  });

  it("drops a waiting menu when the list loses focus", async () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, user } = setup({ rowKeys: tenRows, onOpenMenu });
    act(() => nav().focusList({ rowKey: "r0" }));
    await user.keyboard("{End}");
    const r = { startIndex: 0, stopIndex: 3 };
    act(() => nav().onRowsRendered(r, r));
    const row = screen.getByText("r9");
    const id = row.id;
    row.removeAttribute("id");

    fireEvent.keyDown(ul, { key: "ContextMenu" });
    act(() => ul.blur());
    row.id = id;
    const shown = { startIndex: 6, stopIndex: 9 };
    act(() => nav().onRowsRendered(shown, shown));
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it("drops a waiting menu on another key the list handles", async () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, user } = setup({ rowKeys: tenRows, onOpenMenu });
    act(() => nav().focusList({ rowKey: "r0" }));
    await user.keyboard("{End}");
    const r = { startIndex: 0, stopIndex: 3 };
    act(() => nav().onRowsRendered(r, r));
    const row = screen.getByText("r9");
    const id = row.id;
    row.removeAttribute("id");

    fireEvent.keyDown(ul, { key: "ContextMenu" });
    fireEvent.keyDown(ul, { key: "ArrowUp" });
    row.id = id;
    const shown = { startIndex: 6, stopIndex: 9 };
    act(() => nav().onRowsRendered(shown, shown));
    expect(nav().activeKey).toBe("r8");
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  /** Leaves the context menu waiting on r9, which is not rendered (its id is taken away). */
  const pendMenuOnR9 = async () => {
    const onOpenMenu = vi.fn();
    const utils = setup({ rowKeys: tenRows, onOpenMenu });
    act(() => utils.nav().focusList({ rowKey: "r0" }));
    await utils.user.keyboard("{End}");
    const r = { startIndex: 0, stopIndex: 3 };
    act(() => utils.nav().onRowsRendered(r, r));
    const row = screen.getByText("r9");
    const id = row.id;
    row.removeAttribute("id");
    fireEvent.keyDown(utils.ul, { key: "ContextMenu" });
    const restoreRow = () => {
      row.id = id;
    };
    return { ...utils, onOpenMenu, restoreRow };
  };
  const r9Shown = { startIndex: 6, stopIndex: 9 };

  it("drops a waiting menu when another row is made active", async () => {
    const { nav, onOpenMenu, restoreRow } = await pendMenuOnR9();
    act(() => nav().setActiveKey("r2"));
    restoreRow();
    act(() => nav().onRowsRendered(r9Shown, r9Shown));
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it("opens a waiting menu only once, when its row is rendered", async () => {
    const { nav, onOpenMenu, restoreRow } = await pendMenuOnR9();
    restoreRow();
    act(() => nav().onRowsRendered(r9Shown, r9Shown));
    expect(onOpenMenu).toHaveBeenCalledOnce();
    const more = { startIndex: 5, stopIndex: 9 };
    act(() => nav().onRowsRendered(more, more));
    expect(onOpenMenu).toHaveBeenCalledOnce();
  });

  it("keeps a waiting menu dropped after its row leaves and comes back", async () => {
    const { nav, rerender, onOpenMenu } = await pendMenuOnR9();
    rerender({ rowKeys: tenRows.slice(0, 9) });
    rerender({ rowKeys: tenRows });
    expect(screen.getByText("r9")).toHaveAttribute("id", nav().rowId(9));
    act(() => nav().onRowsRendered(r9Shown, r9Shown));
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it("drops a waiting menu when focusList moves to another row", async () => {
    const { nav, onOpenMenu, restoreRow } = await pendMenuOnR9();
    act(() => nav().focusList({ rowKey: "r2" }));
    restoreRow();
    act(() => nav().onRowsRendered(r9Shown, r9Shown));
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it("drops a waiting menu when the active row follows the current row", () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, rerender } = setup({ rowKeys: tenRows, currentKey: "r9", onOpenMenu });
    const r = { startIndex: 0, stopIndex: 3 };
    act(() => nav().onRowsRendered(r, r));
    const row = screen.getByText("r9");
    const id = row.id;
    row.removeAttribute("id");
    // Follows the current row; the menu key does not stop that.
    act(() => nav().focusList("current"));
    fireEvent.keyDown(ul, { key: "ContextMenu" });

    rerender({ currentKey: "r2" });
    row.id = id;
    act(() => nav().onRowsRendered(r9Shown, r9Shown));
    expect(nav().activeKey).toBe("r2");
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it("scrolls to a rendered row before opening its menu", () => {
    const onOpenMenu = vi.fn();
    const { ul, nav, props } = setup({ onOpenMenu });
    act(() => nav().focusList("first"));
    // focusList scrolls too; only the menu key's own scroll counts.
    vi.mocked(props().scrollToIndex).mockClear();
    fireEvent.keyDown(ul, { key: "ContextMenu" });
    expect(props().scrollToIndex).toHaveBeenCalledExactlyOnceWith(0);
    const scroll = vi.mocked(props().scrollToIndex).mock.invocationCallOrder[0];
    expect(onOpenMenu).toHaveBeenCalledOnce();
    expect(scroll).toBeLessThan(onOpenMenu.mock.invocationCallOrder[0]);
  });

  it("ignores keys with Ctrl, Alt or Meta and during composition", () => {
    const { ul, nav } = setup();
    act(() => ul.focus());

    expect(fireEvent.keyDown(ul, { key: "ArrowDown", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(ul, { key: "ArrowDown", altKey: true })).toBe(true);
    expect(fireEvent.keyDown(ul, { key: "ArrowDown", metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(ul, { key: "ArrowDown", isComposing: true })).toBe(true);
    expect(nav().activeKey).toBe("a");
  });

  it("prevents only the keys it handles", () => {
    const { ul } = setup();
    act(() => ul.focus());

    expect(fireEvent.keyDown(ul, { key: "a" })).toBe(true);
    expect(fireEvent.keyDown(ul, { key: "F6" })).toBe(true);
    expect(fireEvent.keyDown(ul, { key: "ArrowDown" })).toBe(false);
  });

  it("ignores keys that bubble up from inside the list", () => {
    const { ul, nav, props } = setup();
    act(() => ul.focus());

    expect(fireEvent.keyDown(screen.getByText("b"), { key: "ArrowDown" })).toBe(true);
    expect(fireEvent.keyDown(screen.getByText("b"), { key: "Enter" })).toBe(true);
    expect(nav().activeKey).toBe("a");
    expect(props().onOpen).not.toHaveBeenCalled();
  });

  it("ignores keys from a row's portal, such as its context menu", () => {
    const { ul, nav } = setup();
    act(() => ul.focus());

    const menu = screen.getByRole("button", { name: "menu" });
    expect(ul).not.toContainElement(menu);
    expect(fireEvent.keyDown(menu, { key: "ArrowDown" })).toBe(true);
    expect(nav().activeKey).toBe("a");
  });

  it("lands on the current row and follows it until the user moves", async () => {
    const { ul, nav, props, rerender, user } = setup();

    let landed = false;
    act(() => {
      landed = nav().focusList("current");
    });
    expect(landed).toBe(true);
    expect(document.activeElement).toBe(ul);
    expect(nav().activeKey).toBe("a");

    rerender({ currentKey: "c" });
    expect(nav().activeKey).toBe("c");
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(2);

    await user.keyboard("{ArrowUp}");
    expect(nav().activeKey).toBe("b");

    rerender({ currentKey: "a" });
    expect(nav().activeKey).toBe("b");
  });

  it("lands on the current row on Tab and keeps an existing active row", async () => {
    const { ul, nav, props, user } = setup({ rowKeys: tenRows, currentKey: "r5" });

    await user.tab();
    expect(ul).toHaveFocus();
    expect(nav().activeKey).toBe("r5");
    expect(ul).toHaveAttribute("aria-activedescendant", nav().rowId(5));
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(5);

    await user.keyboard("{ArrowDown}");
    expect(nav().activeKey).toBe("r6");
    await user.tab({ shift: true });
    expect(ul).not.toHaveFocus();
    await user.tab();
    expect(ul).toHaveFocus();
    expect(nav().activeKey).toBe("r6");
  });

  it("follows the current row after Tab lands on it", async () => {
    const { nav, rerender, user } = setup({ rowKeys: tenRows, currentKey: "r5" });

    await user.tab();
    rerender({ currentKey: "r7" });

    expect(nav().activeKey).toBe("r7");
  });

  it("lands on the requested row, not the current one, when focusList focuses it", () => {
    const { nav } = setup({ rowKeys: tenRows, currentKey: "r5" });

    act(() => nav().focusList({ rowKey: "r2" }));

    expect(nav().activeKey).toBe("r2");
  });

  it("follows the current row once it appears in the rows", () => {
    const { nav, rerender } = setup({ rowKeys: ["a", "b"], currentKey: "c" });

    act(() => nav().focusList("current"));
    expect(nav().activeKey).toBe("a");

    rerender({ rowKeys: ["a", "b", "c"] });
    expect(nav().activeKey).toBe("c");
  });

  it("stops following the current row on a click or another request", () => {
    const { nav, rerender } = setup();

    act(() => nav().focusList("current"));
    act(() => nav().setActiveKey("b"));
    rerender({ currentKey: "c" });
    expect(nav().activeKey).toBe("b");

    act(() => nav().focusList("current"));
    expect(nav().activeKey).toBe("c");
    act(() => nav().focusList("active"));
    rerender({ currentKey: "a" });
    expect(nav().activeKey).toBe("c");
  });

  it("keeps the active row when rows shift", async () => {
    const { ul, nav, rerender, user } = setup();
    act(() => ul.focus());
    await user.keyboard("{ArrowDown}");

    rerender({ rowKeys: ["x", "a", "b", "c"] });
    expect(nav().activeKey).toBe("b");
    expect(nav().activeIndex).toBe(2);
    expect(ul).toHaveAttribute("aria-activedescendant", nav().rowId(2));
  });

  it("moves to the row now at the position of a removed row", async () => {
    const { ul, nav, rerender, user } = setup();
    act(() => ul.focus());
    await user.keyboard("{End}");

    rerender({ rowKeys: ["a", "b"] });
    expect(nav().activeKey).toBe("b");

    rerender({ rowKeys: ["a", "b", "c"] });
    await user.keyboard("{Home}{ArrowDown}");
    rerender({ rowKeys: ["a", "c"] });
    expect(nav().activeKey).toBe("c");
    expect(nav().activeIndex).toBe(1);
  });

  it("reports becoming empty only when the list had focus", () => {
    const { ul, nav, props, rerender } = setup();

    rerender({ rowKeys: [] });
    expect(props().onBecameEmpty).not.toHaveBeenCalled();

    rerender({ rowKeys: ["a", "b", "c"] });
    act(() => ul.focus());
    act(() => ul.blur());
    rerender({ rowKeys: [] });
    expect(props().onBecameEmpty).not.toHaveBeenCalled();

    rerender({ rowKeys: ["a", "b", "c"] });
    act(() => nav().focusList("first"));
    rerender({ rowKeys: [] });
    expect(props().onBecameEmpty).toHaveBeenCalledOnce();
    expect(nav().activeKey).toBeNull();
    expect(nav().activeIndex).toBe(-1);
  });

  it("lands on a given row key, or the first row when it is absent", () => {
    const { ul, nav, props } = setup();

    act(() => nav().focusList({ rowKey: "b" }));
    expect(document.activeElement).toBe(ul);
    expect(nav().activeKey).toBe("b");
    expect(props().scrollToIndex).toHaveBeenLastCalledWith(1);

    act(() => nav().focusList({ rowKey: "zz" }));
    expect(nav().activeKey).toBe("a");

    act(() => nav().setActiveKey("c"));
    act(() => nav().focusList("active"));
    expect(nav().activeKey).toBe("c");

    act(() => nav().focusList("first"));
    expect(nav().activeKey).toBe("a");
  });

  it("returns false and focuses nothing for an empty list", () => {
    const { ul, nav, props } = setup({ rowKeys: [] });

    let landed = true;
    act(() => {
      landed = nav().focusList("first");
    });
    expect(landed).toBe(false);
    expect(document.activeElement).toBe(document.body);
    expect(props().scrollToIndex).not.toHaveBeenCalled();

    act(() => ul.focus());
    expect(fireEvent.keyDown(ul, { key: "ArrowDown" })).toBe(true);
  });

  it("draws the active row as keyboard-focused only while focused and isKeyboardInUse", () => {
    const { ul, nav, rerender } = setup();

    act(() => nav().setActiveKey("b"));
    expect(nav().isKeyboardActive(1)).toBe(false);

    act(() => ul.focus());
    expect(nav().hasFocus).toBe(true);
    expect(nav().isKeyboardActive(1)).toBe(true);
    expect(nav().isKeyboardActive(0)).toBe(false);

    rerender({ isKeyboardInUse: false });
    expect(nav().isKeyboardActive(1)).toBe(false);

    rerender({ isKeyboardInUse: true });
    act(() => screen.getByText("a").focus());
    expect(nav().hasFocus).toBe(false);
    expect(nav().isKeyboardActive(1)).toBe(false);
  });

  it("draws the active row as keyboard-focused only while it is visible", () => {
    const { nav } = setup({ rowKeys: tenRows });
    act(() => nav().focusList({ rowKey: "r5" }));
    const all = { startIndex: 0, stopIndex: 9 };

    act(() => nav().onRowsRendered({ startIndex: 3, stopIndex: 6 }, all));
    expect(nav().isKeyboardActive(5)).toBe(true);

    // Scrolled past, but still mounted as overscan.
    act(() => nav().onRowsRendered({ startIndex: 6, stopIndex: 9 }, all));
    expect(nav().isKeyboardActive(5)).toBe(false);

    act(() => nav().onRowsRendered({ startIndex: 2, stopIndex: 5 }, all));
    expect(nav().isKeyboardActive(5)).toBe(true);
  });

  /** Calls onRowsRendered with each [visible start, end, rendered start, end], each in its own act. */
  const report = (
    nav: () => ListKeyboardNavigation<string>,
    ...steps: [number, number, number, number][]
  ) => {
    for (const [vs, ve, rs, re] of steps) {
      act(() =>
        nav().onRowsRendered({ startIndex: vs, stopIndex: ve }, { startIndex: rs, stopIndex: re }),
      );
    }
  };

  it("re-renders nothing while scrolling with no active row", () => {
    const { nav, commits } = setup({ rowKeys: tenRows });
    const before = commits();
    report(nav, [0, 2, 0, 4], [1, 3, 0, 5], [3, 5, 1, 7], [5, 7, 3, 9]);
    expect(commits()).toBe(before);
  });

  it("re-renders a scrolled unfocused list only when its active row leaves the rendered rows", () => {
    const { ul, nav, commits } = setup({ rowKeys: tenRows });
    act(() => nav().setActiveKey("r1"));
    report(nav, [0, 2, 0, 4]);
    const before = commits();

    // r1 still rendered, out of sight.
    report(nav, [1, 3, 0, 5], [2, 4, 0, 6]);
    expect(commits()).toBe(before);

    // r1 unmounted.
    report(nav, [4, 6, 2, 8]);
    expect(commits()).toBe(before + 1);
    expect(ul).not.toHaveAttribute("aria-activedescendant");
  });

  it("re-renders a focused list only when its active row crosses the visible or rendered edge", () => {
    const { ul, nav, commits } = setup({ rowKeys: tenRows });
    act(() => nav().focusList({ rowKey: "r5" }));
    report(nav, [3, 6, 1, 8]);
    const before = commits();
    const isKeyboardActive = nav().isKeyboardActive;

    // r5 still visible.
    report(nav, [4, 7, 2, 9]);
    expect(commits()).toBe(before);
    expect(nav().isKeyboardActive).toBe(isKeyboardActive);

    // r5 into the overscan.
    report(nav, [6, 9, 4, 9]);
    expect(commits()).toBe(before + 1);
    expect(nav().isKeyboardActive(5)).toBe(false);
    expect(ul).toHaveAttribute("aria-activedescendant", screen.getByText("r5").id);

    // Still in the overscan.
    report(nav, [7, 9, 5, 9]);
    expect(commits()).toBe(before + 1);

    // r5 unmounted.
    report(nav, [7, 9, 6, 9]);
    expect(commits()).toBe(before + 2);
    expect(ul).not.toHaveAttribute("aria-activedescendant");
  });

  it("draws a row moved to without a scroll from the ranges already reported", () => {
    const { ul, nav } = setup({ rowKeys: tenRows });
    act(() => nav().focusList({ rowKey: "r1" }));
    report(nav, [0, 2, 0, 4]);

    // r2: visible.
    fireEvent.keyDown(ul, { key: "ArrowDown" });
    expect(nav().isKeyboardActive(2)).toBe(true);
    // r3: rendered, not visible (scrollToIndex is a mock).
    fireEvent.keyDown(ul, { key: "ArrowDown" });
    expect(nav().isKeyboardActive(3)).toBe(false);
    expect(ul).toHaveAttribute("aria-activedescendant", screen.getByText("r3").id);
  });

  it("blurs itself when focused by a pointer", () => {
    const { ul, nav } = setup();

    fireEvent.pointerDown(ul);
    act(() => ul.focus());
    expect(document.activeElement).not.toBe(ul);
    expect(nav().hasFocus).toBe(false);

    act(() => ul.focus());
    expect(document.activeElement).toBe(ul);
  });

  it("releasePointerFocus: false keeps the focus after a press on the list", () => {
    const { ul, nav } = setup({ releasePointerFocus: false });

    fireEvent.pointerDown(ul);
    act(() => ul.focus());
    expect(document.activeElement).toBe(ul);
    expect(nav().hasFocus).toBe(true);
  });

  it("keeps a later keyboard focus after a pointer press that did not focus the list", () => {
    const { ul, nav } = setup();

    fireEvent.pointerDown(screen.getByText("b"));
    act(() => screen.getByText("b").focus());
    act(() => ul.focus());
    expect(document.activeElement).toBe(ul);

    fireEvent.pointerDown(ul);
    act(() => ul.blur());
    act(() => ul.focus());
    expect(document.activeElement).toBe(ul);

    act(() => ul.blur());
    fireEvent.pointerDown(ul);
    act(() => nav().focusList("first"));
    expect(document.activeElement).toBe(ul);
  });

  it("releases focus on pointerup after a press inside the focused list", () => {
    const { ul, nav } = setup();
    act(() => nav().focusList("first"));

    fireEvent.pointerDown(ul);
    expect(document.activeElement).toBe(ul);
    fireEvent.pointerUp(window);
    expect(document.activeElement).not.toBe(ul);
    expect(nav().hasFocus).toBe(false);
  });

  it("keeps focus during a drag and after a cancelled press", () => {
    const { ul, nav } = setup();
    act(() => nav().focusList("first"));

    fireEvent.pointerDown(ul);
    fireEvent.pointerMove(window);
    expect(document.activeElement).toBe(ul);

    fireEvent.pointerCancel(window);
    fireEvent.pointerUp(window);
    expect(document.activeElement).toBe(ul);
  });

  it("keeps a later keyboard focus after a press that focused nothing", () => {
    const { ul } = setup();

    // A right-click on a row whose mousedown is prevented.
    fireEvent.pointerDown(screen.getByText("b"));
    fireEvent.pointerUp(window);
    act(() => ul.focus());

    expect(document.activeElement).toBe(ul);
  });

  it("releases a focused row on pointerup and keeps the next keyboard focus", () => {
    const { ul, nav } = setup();
    const row = screen.getByText("b");
    act(() => row.focus());

    fireEvent.pointerDown(row);
    fireEvent.pointerUp(window);
    expect(document.activeElement).toBe(document.body);

    act(() => nav().focusList("first"));
    expect(document.activeElement).toBe(ul);
    act(() => ul.blur());
    act(() => ul.focus());
    expect(document.activeElement).toBe(ul);
  });

  it("points aria-activedescendant at the active row only while it is rendered", () => {
    const { ul, nav } = setup({ rowKeys: tenRows });
    expect(ul).not.toHaveAttribute("aria-activedescendant");

    act(() => nav().setActiveKey("r5"));
    expect(ul).toHaveAttribute("aria-activedescendant", screen.getByText("r5").id);

    act(() =>
      nav().onRowsRendered({ startIndex: 0, stopIndex: 2 }, { startIndex: 0, stopIndex: 2 }),
    );
    expect(ul).not.toHaveAttribute("aria-activedescendant");

    act(() => nav().setActiveKey("r1"));
    expect(ul).toHaveAttribute("aria-activedescendant", screen.getByText("r1").id);
  });

  it("setActiveKey stays the same function when the rows change", () => {
    const { nav, rerender } = setup();
    const { setActiveKey } = nav();

    rerender({ rowKeys: ["d", "a", "b"] });
    expect(nav().setActiveKey).toBe(setActiveKey);
    act(() => setActiveKey("d"));
    expect(nav().activeIndex).toBe(0);
  });

  describe("with several columns", () => {
    // 0 1 2
    // 3 4 5
    // 6 7
    const eight = Array.from({ length: 8 }, (_, i) => `r${i}`);
    const grid = (overrides: Partial<Options> = {}) =>
      setup({ rowKeys: eight, columns: 3, pageSize: () => 2, ...overrides });

    it.each([
      ["{ArrowRight}", 0, 1],
      ["{ArrowRight}", 2, 3],
      ["{ArrowRight}", 7, 7],
      ["{ArrowLeft}", 3, 2],
      ["{ArrowLeft}", 0, 0],
      ["{ArrowDown}", 1, 4],
      ["{ArrowDown}", 4, 7],
      ["{ArrowDown}", 5, 7],
      ["{ArrowDown}", 6, 6],
      ["{ArrowUp}", 7, 4],
      ["{ArrowUp}", 1, 1],
      ["{PageDown}", 1, 7],
      ["{PageDown}", 2, 7],
      ["{PageDown}", 6, 6],
      ["{PageUp}", 7, 1],
      ["{PageUp}", 4, 1],
      ["{Home}", 7, 0],
      ["{End}", 0, 7],
    ])("%s goes from %i to %i", async (key, from, to) => {
      const { ul, nav, props, user } = grid();
      act(() => ul.focus());
      act(() => nav().setActiveKey(`r${from}`));

      await user.keyboard(key);
      expect(nav().activeIndex).toBe(to);
      expect(props().scrollToIndex).toHaveBeenLastCalledWith(to);
    });

    it.each(["{ArrowRight}", "{ArrowLeft}"])(
      "%s without an active item goes to the first",
      async (key) => {
        const { ul, nav, rerender, user } = grid({ rowKeys: [] });
        act(() => ul.focus());
        rerender({ rowKeys: eight });
        expect(nav().activeIndex).toBe(-1);

        await user.keyboard(key);
        expect(nav().activeIndex).toBe(0);
      },
    );

    it("draws and points at an item of the ranges reported in items", () => {
      const { ul, nav } = grid();
      act(() => ul.focus());
      act(() => nav().setActiveKey("r4"));
      act(() =>
        nav().onRowsRendered({ startIndex: 3, stopIndex: 5 }, { startIndex: 0, stopIndex: 7 }),
      );

      expect(nav().isKeyboardActive(4)).toBe(true);
      expect(nav().isKeyboardActive(3)).toBe(false);
      expect(ul).toHaveAttribute("aria-activedescendant", nav().rowId(4));
    });
  });
});
