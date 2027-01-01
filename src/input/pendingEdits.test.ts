import { describe, expect, it, vi } from "vitest";
import { commitPendingEdit, registerPendingEdit } from "./pendingEdits";

describe("pendingEdits", () => {
  it("returns false for an unregistered target", () => {
    const input = document.createElement("input");
    expect(commitPendingEdit(null)).toBe(false);
    expect(commitPendingEdit(input)).toBe(false);
  });

  it("runs the registered commit for an element and returns its result", () => {
    const input = document.createElement("input");
    const commit = vi.fn(() => true);
    const unregister = registerPendingEdit(input, commit);

    expect(commitPendingEdit(input)).toBe(true);
    expect(commit).toHaveBeenCalledOnce();

    commit.mockReturnValue(false);
    expect(commitPendingEdit(input)).toBe(false);
    expect(commit).toHaveBeenCalledTimes(2);

    unregister();
  });

  it("returns false after unregistering", () => {
    const input = document.createElement("input");
    const commit = vi.fn(() => true);
    const unregister = registerPendingEdit(input, commit);

    unregister();

    expect(commitPendingEdit(input)).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });
});
