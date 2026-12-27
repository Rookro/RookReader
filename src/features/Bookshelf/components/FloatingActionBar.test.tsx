import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/utils";
import FloatingActionBar from "./FloatingActionBar";

describe("FloatingActionBar", () => {
  const user = userEvent.setup();
  const defaultProps = {
    selectionCount: 2,
    onClear: vi.fn(),
    onSetCollections: vi.fn(),
    onSetSeries: vi.fn(),
    onSetTags: vi.fn(),
    onDelete: vi.fn(),
  };

  it("should render selection count and buttons", () => {
    renderWithProviders(<FloatingActionBar {...defaultProps} />);

    expect(screen.getByText(/2 selected/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Set collections/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Set series/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Set tags/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Remove book/i })).toBeInTheDocument();
  });

  it.each([
    ["Set collections", "Collections"],
    ["Set series", "Series"],
    ["Set tags", "Tags"],
    ["Remove books", "Remove"],
  ])("%s keeps its name and has the short text %s for a narrow bar", (name, short) => {
    renderWithProviders(<FloatingActionBar {...defaultProps} />);

    const button = screen.getByRole("button", { name });
    expect(button).toHaveAttribute("aria-label", name);
    expect(within(button).getByText(name)).toBeInTheDocument();
    expect(within(button).getByText(short)).toBeInTheDocument();
  });

  it("lets the pointer through beside the bar", () => {
    const ref = createRef<HTMLDivElement>();
    renderWithProviders(<FloatingActionBar {...defaultProps} ref={ref} />);

    expect(ref.current).toHaveStyle({ pointerEvents: "auto" });
    expect(ref.current?.parentElement).toHaveStyle({ pointerEvents: "none" });
  });

  it("should call callbacks when buttons are clicked", async () => {
    renderWithProviders(<FloatingActionBar {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: /Set collections/i }));
    expect(defaultProps.onSetCollections).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Set series/i }));
    expect(defaultProps.onSetSeries).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Set tags/i }));
    expect(defaultProps.onSetTags).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Remove book/i }));
    expect(defaultProps.onDelete).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(defaultProps.onClear).toHaveBeenCalled();
  });

  it("should return null if count is 0", () => {
    const { container } = renderWithProviders(
      <FloatingActionBar {...defaultProps} selectionCount={0} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
