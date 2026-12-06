import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/utils";
import CardClickArea from "./CardClickArea";

describe("CardClickArea", () => {
  it("calls onClick and starts a ripple on mouse down", () => {
    const onClick = vi.fn();
    const { container } = renderWithProviders(
      <CardClickArea onClick={onClick}>content</CardClickArea>,
    );
    const area = screen.getByText("content");

    fireEvent.mouseDown(area);
    expect(container.querySelector(".MuiTouchRipple-ripple")).not.toBeNull();
    fireEvent.mouseUp(area);
    fireEvent.click(area);

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("starts no ripple for a right press, and a context menu ends a running one", () => {
    const { container } = renderWithProviders(
      <CardClickArea onClick={vi.fn()}>content</CardClickArea>,
    );
    const area = screen.getByText("content");

    fireEvent.mouseDown(area, { button: 2 });
    expect(container.querySelector(".MuiTouchRipple-ripple")).toBeNull();

    fireEvent.mouseDown(area, { button: 0 });
    fireEvent.contextMenu(area);
    expect(container.querySelector(".MuiTouchRipple-childLeaving")).not.toBeNull();
  });

  it("has no role and no tabIndex", () => {
    const { container } = renderWithProviders(
      <CardClickArea onClick={vi.fn()}>content</CardClickArea>,
    );
    expect(container.querySelector("[role]")).toBeNull();
    expect(container.querySelector("[tabindex]")).toBeNull();
  });
});
