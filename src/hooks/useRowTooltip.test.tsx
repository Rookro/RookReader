import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Tooltip from "../components/ui/Tooltip";
import { useRowTooltip } from "./useRowTooltip";
import { ViewShownContext } from "./useViewShown";

/** A row whose tooltip uses the hook. Only the row with the test id `row` has a size. */
function Row({ keyboardActive, testId = "row" }: { keyboardActive: boolean; testId?: string }) {
  const tooltip = useRowTooltip(keyboardActive);
  return (
    <Tooltip title="Row title" placement="right-start" {...tooltip}>
      <div data-testid={testId}>Row</div>
    </Tooltip>
  );
}

// jsdom's viewport has no size, so Popper flips `right-start` and lands on the row's left/top.
const AT_ROW = "translate(100px, 200px)";
const at = (x: number, y: number) => `translate(${x}px, ${y}px)`;
const tooltipTransform = () => screen.getByRole("tooltip").style.transform;

/** Moves the mouse over a row; MUI records the position only while the row follows the cursor. */
const pointAt = (element: HTMLElement, x: number, y: number) =>
  fireEvent.mouseMove(element, { clientX: x, clientY: y });

/** Lets Popper apply its position, well within the tooltip's 200 ms fade-out. */
const flush = () => act(async () => {});

describe("useRowTooltip", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.testid === "row" ? new DOMRect(100, 200, 200, 30) : new DOMRect();
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the tooltip beside the row while keyboard-active", async () => {
    const { rerender } = render(<Row keyboardActive={false} />);
    pointAt(screen.getByTestId("row"), 500, 600);

    rerender(<Row keyboardActive={true} />);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Row title");
    await waitFor(() => expect(tooltipTransform()).toBe(AT_ROW));
  });

  it("shows the tooltip on hover after the delay, at the cursor", async () => {
    render(<Row keyboardActive={false} />);
    const row = screen.getByTestId("row");

    pointAt(row, 500, 600);
    fireEvent.mouseOver(row);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    expect(await screen.findByRole("tooltip")).toHaveTextContent("Row title");
    await waitFor(() => expect(tooltipTransform()).toBe(at(500, 600)));
  });

  it("hides the keyboard tooltip when the row stops being keyboard-active", async () => {
    const { rerender } = render(<Row keyboardActive={true} />);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    rerender(<Row keyboardActive={false} />);

    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  });

  it("fades the keyboard tooltip out beside the row, not at the cursor", async () => {
    const { rerender } = render(<Row keyboardActive={false} />);
    pointAt(screen.getByTestId("row"), 500, 600);
    rerender(<Row keyboardActive={true} />);
    await waitFor(() => expect(tooltipTransform()).toBe(AT_ROW));

    rerender(<Row keyboardActive={false} />);
    await flush();

    expect(tooltipTransform()).toBe(AT_ROW);
  });

  it("fades a hovered tooltip out at the cursor", async () => {
    render(<Row keyboardActive={false} />);
    const row = screen.getByTestId("row");
    pointAt(row, 500, 600);
    fireEvent.mouseOver(row);
    await screen.findByRole("tooltip");
    await waitFor(() => expect(tooltipTransform()).toBe(at(500, 600)));

    await user.unhover(row);
    await flush();

    expect(tooltipTransform()).toBe(at(500, 600));
  });

  it("shows a later hover at the current cursor after the keyboard left the row", async () => {
    const { rerender } = render(<Row keyboardActive={false} />);
    const row = screen.getByTestId("row");
    pointAt(row, 500, 600);
    rerender(<Row keyboardActive={true} />);
    await waitFor(() => expect(tooltipTransform()).toBe(AT_ROW));
    rerender(<Row keyboardActive={false} />);
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());

    // The mouse stops before the tooltip opens, so no later move can correct a stale position.
    pointAt(row, 700, 800);
    fireEvent.mouseOver(row);

    await screen.findByRole("tooltip");
    await waitFor(() => expect(tooltipTransform()).toBe(at(700, 800)));
  });

  it("fades out beside the row when the row mounts keyboard-active", async () => {
    const { rerender } = render(<Row testId="other" keyboardActive={false} />);
    pointAt(screen.getByTestId("other"), 500, 600);

    // The list scrolls the keyboard's row into view.
    rerender(
      <>
        <Row testId="other" keyboardActive={false} />
        <Row keyboardActive={true} />
      </>,
    );
    await waitFor(() => expect(tooltipTransform()).toBe(AT_ROW));
    rerender(
      <>
        <Row testId="other" keyboardActive={false} />
        <Row keyboardActive={false} />
      </>,
    );
    await flush();

    expect(tooltipTransform()).toBe(AT_ROW);
  });

  it("keeps the tooltip beside the row when the keyboard leaves and returns at once", async () => {
    const { rerender } = render(<Row keyboardActive={false} />);
    pointAt(screen.getByTestId("row"), 500, 600);
    rerender(<Row keyboardActive={true} />);
    await waitFor(() => expect(tooltipTransform()).toBe(AT_ROW));

    rerender(<Row keyboardActive={false} />);
    rerender(<Row keyboardActive={true} />);
    await flush();

    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(tooltipTransform()).toBe(AT_ROW);
  });

  it("forgets the hover while its view is hidden and stays closed on return", async () => {
    const inView = (shown: boolean) => (
      <ViewShownContext value={shown}>
        <Row keyboardActive={false} />
      </ViewShownContext>
    );
    const { rerender } = render(inView(true));
    fireEvent.mouseOver(screen.getByTestId("row"));
    await screen.findByRole("tooltip");

    rerender(inView(false));
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());

    rerender(inView(true));
    await flush();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  describe("while its view is hidden", () => {
    let shown = true;
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ViewShownContext value={shown}>{children}</ViewShownContext>
    );

    beforeEach(() => {
      shown = true;
    });

    it("reports the tooltip closed", () => {
      shown = false;
      const { result } = renderHook(() => useRowTooltip(true), { wrapper });

      expect(result.current.open).toBe(false);
    });

    it("keeps the tooltip at the cursor when the row was hovered and keyboard-active", () => {
      const { result, rerender } = renderHook(() => useRowTooltip(true), { wrapper });
      act(() => {
        result.current.ref(document.createElement("div"));
        result.current.onOpen();
      });
      expect(result.current.slotProps).toBeUndefined();

      shown = false;
      rerender();

      expect(result.current.slotProps).toBeUndefined();
    });
  });
});
