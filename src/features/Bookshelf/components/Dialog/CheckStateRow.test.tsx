import Add from "@mui/icons-material/Add";
import { List } from "@mui/material";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CheckState } from "../../utils/checkSelection";
import CheckStateRow from "./CheckStateRow";

describe("CheckStateRow", () => {
  const user = userEvent.setup();

  /** Renders a row named "Shelf 1" and returns its toggle callback. */
  const renderRow = (state: CheckState = "unchecked") => {
    const onToggle = vi.fn();
    render(
      <List>
        <CheckStateRow
          icon={<Add data-testid="icon" />}
          name="Shelf 1"
          state={state}
          onToggle={onToggle}
        />
      </List>,
    );
    return onToggle;
  };

  it.each([
    ["the name", () => screen.getByText("Shelf 1")],
    ["the icon", () => screen.getByTestId("icon")],
    ["the checkbox", () => screen.getByRole("checkbox")],
  ])("toggles once on a click on %s", async (_target, element) => {
    const onToggle = renderRow();

    await user.click(element());

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("is one focus stop, which Space toggles", async () => {
    const onToggle = renderRow();

    await user.tab();
    expect(screen.getByRole("checkbox", { name: "Shelf 1" })).toHaveFocus();
    await user.keyboard(" ");
    expect(onToggle).toHaveBeenCalledTimes(1);

    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it("shows a checked item", () => {
    renderRow("checked");
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("shows an item only some of the books have", () => {
    renderRow("mixed");
    expect(screen.getByRole("checkbox")).toBePartiallyChecked();
  });

  it("shows an unchecked item", () => {
    renderRow("unchecked");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("checkbox")).not.toBePartiallyChecked();
  });
});
