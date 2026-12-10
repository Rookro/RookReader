import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewShownContext } from "../../hooks/useViewShown";
import Tooltip from "./Tooltip";

/** A tooltip in a view that is shown or hidden. */
function Shown({
  shown,
  onOpen,
  enterNextDelay,
}: {
  shown: boolean;
  onOpen?: () => void;
  enterNextDelay?: number;
}) {
  return (
    <ViewShownContext value={shown}>
      <Tooltip title="Tip" onOpen={onOpen} enterNextDelay={enterNextDelay}>
        <button type="button">anchor</button>
      </Tooltip>
    </ViewShownContext>
  );
}

/** A tooltip whose caller controls `open`, in a view that is shown or hidden. */
function Controlled({
  shown,
  open,
  onOpen,
}: {
  shown: boolean;
  open: boolean;
  onOpen?: () => void;
}) {
  return (
    <ViewShownContext value={shown}>
      <Tooltip title="Tip" open={open} onOpen={onOpen}>
        <button type="button">anchor</button>
      </Tooltip>
    </ViewShownContext>
  );
}

// jsdom has no :focus-visible; claim it for this element.
const claimFocusVisible = (target: HTMLElement) => {
  const matches = target.matches.bind(target);
  return vi
    .spyOn(target, "matches")
    .mockImplementation((selector: string) => selector === ":focus-visible" || matches(selector));
};

const noTooltip = () => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

describe("Tooltip", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("closes an open tooltip when its view hides, without the pointer leaving", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Shown shown />);
    await user.hover(screen.getByRole("button"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tip");

    rerender(<Shown shown={false} />);

    await waitFor(noTooltip);
  });

  it("stays closed when its view is shown again without the pointer moving", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Shown shown />);
    await user.hover(screen.getByRole("button"));
    await screen.findByRole("tooltip");
    rerender(<Shown shown={false} />);
    await waitFor(noTooltip);

    rerender(<Shown shown />);
    await act(async () => {});

    noTooltip();
  });

  it("does not open, nor call onOpen, when its enter delay ends while hidden", () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    // Earlier tests leave MUI's module-level hysteresis on, which would make the delay 0 ms.
    const { rerender } = render(<Shown shown onOpen={onOpen} enterNextDelay={100} />);

    fireEvent.mouseOver(screen.getByRole("button"));
    rerender(<Shown shown={false} onOpen={onOpen} enterNextDelay={100} />);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    noTooltip();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("closes a tooltip opened by keyboard focus when its view hides", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Shown shown />);
    claimFocusVisible(screen.getByRole("button"));

    await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tip");

    rerender(<Shown shown={false} />);
    await waitFor(noTooltip);

    rerender(<Shown shown />);
    await act(async () => {});
    noTooltip();
  });

  it("keeps a controlled caller's open authoritative", async () => {
    const onOpen = vi.fn();
    render(<Controlled shown open={false} onOpen={onOpen} />);

    fireEvent.mouseOver(screen.getByRole("button"));

    await waitFor(() => expect(onOpen).toHaveBeenCalled());
    noTooltip();
  });

  it("closes a controlled open tooltip while its view is hidden, and shows it again on return", async () => {
    const { rerender } = render(<Controlled shown open />);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Tip");

    rerender(<Controlled shown={false} open />);
    await waitFor(noTooltip);

    rerender(<Controlled shown open />);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tip");
  });

  // Once its anchor is display: none, MUI's popper measures it at (0,0), so a fade would show
  // the tooltip at the window's corner.
  it("removes the tooltip at once, without its fade, when its view hides", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Controlled shown open />);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    rerender(<Controlled shown={false} open />);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    noTooltip();
  });

  it("works like MUI's tooltip outside a view", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip title="Tip">
        <button type="button">anchor</button>
      </Tooltip>,
    );

    await user.hover(screen.getByRole("button"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tip");

    await user.unhover(screen.getByRole("button"));
    await waitFor(noTooltip);
  });
});
