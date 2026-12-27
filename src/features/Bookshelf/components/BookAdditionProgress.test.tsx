import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookAdditionProgressed } from "../../../store/actions";
import { renderWithProviders } from "../../../test/utils";
import { addBooksToBookshelf } from "../slice";
import BookAdditionProgress from "./BookAdditionProgress";

describe("BookAdditionProgress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    const { store } = renderWithProviders(<BookAdditionProgress />);
    const dispatch = (action: Parameters<typeof store.dispatch>[0]) =>
      act(() => {
        store.dispatch(action);
      });
    const arg = (count: number) => ({
      collectionId: null,
      seriesId: null,
      paths: Array.from({ length: count }, (_, i) => `/${i}.zip`),
    });
    return {
      start: (count: number) => dispatch(addBooksToBookshelf.pending("a", arg(count))),
      progress: (done: number) => dispatch(bookAdditionProgressed({ requestId: "a", done })),
      finish: (count: number) =>
        dispatch(
          addBooksToBookshelf.fulfilled(
            { added: count, alreadyThere: 0, failures: [] },
            "a",
            arg(count),
          ),
        ),
    };
  };
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const bar = () => screen.queryByRole("progressbar", { name: "Adding books" });

  it("appears after half a second", () => {
    const { start } = setup();

    start(2);
    wait(499);
    expect(bar()).not.toBeInTheDocument();

    wait(1);
    expect(bar()).toHaveAttribute("aria-valuetext", "0 / 2");
    expect(screen.getByText("0 / 2")).toBeInTheDocument();
  });

  it("does not appear for a short addition", () => {
    const { start, finish } = setup();

    start(2);
    wait(300);
    finish(2);
    wait(1000);

    expect(bar()).not.toBeInTheDocument();
  });

  it("follows the progress", () => {
    const { start, progress } = setup();
    start(3);
    wait(500);

    progress(1);

    expect(bar()).toHaveAttribute("aria-valuenow", "33");
    expect(bar()).toHaveAttribute("aria-valuetext", "1 / 3");
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("goes away at the end and waits again the next time", () => {
    const { start, finish } = setup();
    start(2);
    wait(500);

    finish(2);
    expect(bar()).not.toBeInTheDocument();
    expect(screen.queryByText("2 / 2")).not.toBeInTheDocument();

    start(2);
    wait(499);
    expect(bar()).not.toBeInTheDocument();
  });

  it("announces only the label, from a region that was there before", () => {
    const { start } = setup();
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();

    start(2);
    wait(500);

    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent(/^Adding books$/);
  });
});
