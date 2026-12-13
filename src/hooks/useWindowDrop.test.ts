import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDragDropEvent } from "./useDragDropEvent";
import { useWindowDrop } from "./useWindowDrop";

vi.mock("./useDragDropEvent", () => ({ useDragDropEvent: vi.fn() }));

const handlers = () => {
  const last = vi.mocked(useDragDropEvent).mock.lastCall?.[0];
  if (!last) {
    throw new Error("useDragDropEvent was not called");
  }
  return last;
};

describe("useWindowDrop", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("reports a drag over the window until it leaves", () => {
    const { result } = renderHook(() => useWindowDrop(vi.fn()));
    expect(result.current).toBe(false);

    act(() => handlers().onDrag?.());
    expect(result.current).toBe(true);

    act(() => handlers().onLeave?.());
    expect(result.current).toBe(false);
  });

  it("hands over the dropped paths and ends the drag", () => {
    const onDrop = vi.fn();
    const { result } = renderHook(() => useWindowDrop(onDrop));

    act(() => handlers().onDrag?.());
    act(() => handlers().onDrop?.(["/a.zip"]));

    expect(onDrop).toHaveBeenCalledWith(["/a.zip"]);
    expect(result.current).toBe(false);
  });

  it("reports no drag while disabled", () => {
    const seen: boolean[] = [];
    const { rerender } = renderHook(
      ({ enabled }) => {
        const isDragging = useWindowDrop(vi.fn(), enabled);
        seen.push(isDragging);
        return isDragging;
      },
      { initialProps: { enabled: true } },
    );
    act(() => handlers().onDrag?.());
    expect(seen.at(-1)).toBe(true);

    seen.length = 0;
    rerender({ enabled: false });

    // The first render after disabling already reports no drag, before any effect resets it.
    expect(seen[0]).toBe(false);
    expect(seen.every((value) => value === false)).toBe(true);
  });

  it("forwards enabled to the window listener", () => {
    renderHook(() => useWindowDrop(vi.fn(), false));

    expect(handlers().enabled).toBe(false);
  });

  it("starts clean when re-enabled", () => {
    const { result, rerender } = renderHook(({ enabled }) => useWindowDrop(vi.fn(), enabled), {
      initialProps: { enabled: true },
    });
    act(() => handlers().onDrag?.());

    rerender({ enabled: false });
    rerender({ enabled: true });

    expect(result.current).toBe(false);
  });

  it("ignores drag and drop while a modal is open", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);

    const onDrop = vi.fn();
    const { result } = renderHook(() => useWindowDrop(onDrop));

    act(() => handlers().onDrag?.());
    expect(result.current).toBe(false);

    act(() => handlers().onDrop?.(["/a.zip"]));
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("clears an active drag if a modal opens before drop", () => {
    const onDrop = vi.fn();
    const { result } = renderHook(() => useWindowDrop(onDrop));

    act(() => handlers().onDrag?.());
    expect(result.current).toBe(true);

    const modal = document.createElement("div");
    modal.className = "MuiModal-root";
    document.body.appendChild(modal);

    act(() => handlers().onDrag?.());
    expect(result.current).toBe(false);

    act(() => handlers().onDrop?.(["/a.zip"]));
    expect(onDrop).not.toHaveBeenCalled();
  });
});
