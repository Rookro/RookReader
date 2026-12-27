import { act, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { deferred } from "../../../test/utils";
import { type NameFormOptions, useNameForm } from "./useNameForm";

describe("useNameForm", () => {
  const setup = (overrides?: Partial<NameFormOptions>) => {
    const options: NameFormOptions = {
      open: true,
      initialName: "",
      items: [{ id: 1, name: "SF" }],
      onSave: vi.fn(async () => true),
      onClose: vi.fn(),
      ...overrides,
    };
    const committed: { open: boolean; name: string }[] = [];
    const hook = renderHook(
      (props: NameFormOptions) => {
        const form = useNameForm(props);
        useLayoutEffect(() => {
          committed.push({ open: props.open, name: form.name });
        });
        return form;
      },
      { initialProps: options },
    );
    return { ...hook, options, committed };
  };

  it("saves the trimmed name and closes", async () => {
    const { result, options } = setup();
    act(() => result.current.setName("  Comics "));
    await act(() => result.current.save());
    expect(options.onSave).toHaveBeenCalledExactlyOnceWith("Comics");
    expect(options.onClose).toHaveBeenCalledOnce();
  });

  it("stays open and keeps the name when saving fails", async () => {
    const onSave = vi.fn(async () => false);
    const { result, options } = setup({ onSave });
    act(() => result.current.setName("Comics"));
    await act(() => result.current.save());
    expect(options.onClose).not.toHaveBeenCalled();
    expect(result.current.name).toBe("Comics");
    await act(() => result.current.save());
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("tells of a used name again after a failed save", async () => {
    const { result, options, rerender } = setup({ onSave: vi.fn(async () => false) });
    act(() => result.current.setName("Comics"));
    await act(() => result.current.save());
    rerender({ ...options, items: [{ id: 2, name: "Comics" }] });
    expect(result.current.isTaken).toBe(true);
  });

  it.each([
    ["blank", "  ", false],
    ["used", " SF ", true],
  ])("refuses a %s name", async (_case, name, isTaken) => {
    const { result, options } = setup();
    act(() => result.current.setName(name));
    expect(result.current.canSave).toBe(false);
    expect(result.current.isTaken).toBe(isTaken);
    await act(() => result.current.save());
    expect(options.onSave).not.toHaveBeenCalled();
  });

  it("lets the edited item keep its name", () => {
    const { result } = setup({ initialName: "SF", editedId: 1 });
    expect(result.current.isTaken).toBe(false);
    expect(result.current.canSave).toBe(true);
  });

  it("saves once while a save is running", async () => {
    const { promise, resolve } = deferred<boolean>();
    const { result, options } = setup({ onSave: vi.fn(() => promise) });
    act(() => result.current.setName("Comics"));
    await act(async () => {
      const saves = [result.current.save(), result.current.save()];
      resolve(true);
      await Promise.all(saves);
    });
    expect(options.onSave).toHaveBeenCalledOnce();
    expect(options.onClose).toHaveBeenCalledOnce();
  });

  // A second click can arrive before the closing has rendered.
  it("does not save again right after a successful save", async () => {
    const { result, options } = setup();
    act(() => result.current.setName("Comics"));
    await act(() => result.current.save());
    await act(() => result.current.save());
    expect(options.onSave).toHaveBeenCalledOnce();
  });

  // The button stays on screen while the dialog fades out.
  it("does not save again after it was closed", async () => {
    const { result, options, rerender } = setup();
    act(() => result.current.setName("Comics"));
    rerender({ ...options, open: false });
    await act(() => result.current.save());
    expect(options.onSave).not.toHaveBeenCalled();
  });

  it("does not call its own new name used", async () => {
    const { promise, resolve } = deferred<boolean>();
    const { result, options, rerender } = setup({ onSave: vi.fn(() => promise) });
    act(() => result.current.setName("Comics"));
    let saving: Promise<void> | undefined;
    act(() => {
      saving = result.current.save();
    });
    // The name joins the list before the answer reaches the form.
    const items = [...options.items, { id: 2, name: "Comics" }];
    rerender({ ...options, items });
    expect(result.current.isTaken).toBe(false);
    await act(async () => {
      resolve(true);
      await saving;
    });
    rerender({ ...options, items, open: false });
    expect(result.current.isTaken).toBe(false);
  });

  it("still tells of a used name after a cancel", () => {
    const { result, options, rerender } = setup();
    act(() => result.current.setName("SF"));
    rerender({ ...options, open: false });
    expect(result.current.isTaken).toBe(true);
  });

  it("starts from the given name at each opening, from the first commit on", () => {
    const { result, options, rerender, committed } = setup({ initialName: "First" });
    act(() => result.current.setName("Typed"));
    rerender({ ...options, open: false });
    committed.length = 0;
    rerender({ ...options, initialName: "Second" });
    expect(result.current.name).toBe("Second");
    expect(committed.filter(({ open }) => open).map(({ name }) => name)).not.toContain("Typed");

    rerender({ ...options, initialName: "Third" });
    expect(result.current.name).toBe("Second");
  });

  it("ignores the answer to a save of an earlier opening", async () => {
    const first = deferred<boolean>();
    const onSave = vi.fn(() => first.promise);
    const { result, options, rerender } = setup({ onSave });
    act(() => result.current.setName("First"));
    let firstSave: Promise<void> | undefined;
    act(() => {
      firstSave = result.current.save();
    });
    rerender({ ...options, open: false });
    rerender(options);
    act(() => result.current.setName("Second"));

    // A new save works while the old one is still running.
    const second = deferred<boolean>();
    onSave.mockReturnValue(second.promise);
    let secondSave: Promise<void> | undefined;
    act(() => {
      secondSave = result.current.save();
    });
    expect(onSave).toHaveBeenLastCalledWith("Second");

    await act(async () => {
      first.resolve(true);
      await firstSave;
    });
    expect(options.onClose).not.toHaveBeenCalled();

    await act(async () => {
      second.resolve(true);
      await secondSave;
    });
    expect(options.onClose).toHaveBeenCalledOnce();
  });
});
