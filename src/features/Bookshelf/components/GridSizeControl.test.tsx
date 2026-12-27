import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/utils";
import GridSizeControl from "./GridSizeControl";

describe("GridSizeControl", () => {
  const SIZES = ["Small", "Medium", "Large"];
  const size = (name: string) => screen.getByRole("button", { name: `Grid size: ${name}` });

  it("shows a letter per size, marks the one in use, and reports a press", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<GridSizeControl value={1} onChange={onChange} />);

    expect(screen.getByRole("group", { name: "Change grid size" })).toBeInTheDocument();
    expect(SIZES.map((name) => size(name).textContent)).toEqual(["S", "M", "L"]);
    expect(SIZES.map((name) => size(name).getAttribute("aria-pressed"))).toEqual([
      "false",
      "true",
      "false",
    ]);

    await user.click(size("Large"));
    await user.click(size("Small"));
    expect(onChange.mock.calls).toEqual([[2], [0]]);
  });

  it("a press on the size in use changes nothing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<GridSizeControl value={1} onChange={onChange} />);

    await user.click(size("Medium"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
