import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import ShortcutRow from "./ShortcutRow";

const renderRow = (disabled: boolean) => {
  const onRemove = vi.fn();
  renderWithProviders(
    <ShortcutRow
      shortcut={{ scope: "reader", command: "nextPage" }}
      bindings={["Space", "PageDown"]}
      isDefault={false}
      disabled={disabled}
      onAdd={vi.fn()}
      onRemove={onRemove}
      onReset={vi.fn()}
    />,
  );
  return onRemove;
};

describe("ShortcutRow", () => {
  const user = userEvent.setup();

  it("removes the focused chip's binding on Delete", async () => {
    const onRemove = renderRow(false);
    screen.getByRole("button", { name: "Page Down" }).focus();

    await user.keyboard("{Delete}");

    expect(onRemove).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("ignores Delete on a disabled chip", async () => {
    const onRemove = renderRow(true);
    const chip = screen.getByRole("button", { name: "Page Down" });
    chip.focus();
    expect(chip).toHaveFocus();

    await user.keyboard("{Delete}");

    expect(onRemove).not.toHaveBeenCalled();
  });
});
