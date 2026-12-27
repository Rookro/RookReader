import { act } from "@testing-library/react";
import type { AllotmentProps } from "allotment";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import MenuList from "./MenuList";

interface PaneProps {
  minSize?: number;
  children: ReactNode;
}
const { split } = vi.hoisted(() => ({
  split: { props: undefined as AllotmentProps | undefined, panes: [] as { minSize?: number }[] },
}));
// jsdom lays nothing out, so the real split gives no sizes.
vi.mock("allotment", () => {
  const Allotment = (props: AllotmentProps) => {
    split.props = props;
    split.panes = [];
    return <div>{props.children}</div>;
  };
  Allotment.Pane = ({ children, ...props }: PaneProps) => {
    split.panes.push(props);
    return <div>{children}</div>;
  };
  return { Allotment };
});

const KEY = "bookshelf-left-pane-section-heights";

const renderList = () =>
  renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <MenuList onClickAddCollection={vi.fn()} onClickAddBookTag={vi.fn()} />
    </BookshelfKeyboardProvider>,
    { preloadedState: createBasePreloadedState() },
  );

describe("MenuList: the split between the collections and the tags", () => {
  beforeEach(() => {
    localStorage.clear();
    split.props = undefined;
    split.panes = [];
  });

  it("the sections are the panes of a vertical split, half and half at first", () => {
    renderList();

    expect(split.props).toMatchObject({ vertical: true, defaultSizes: undefined });
    // The ratio, not the height of one section, is kept when the window's height changes.
    expect(split.props?.proportionalLayout).not.toBe(false);
    expect(split.panes.map((pane) => pane.minSize)).toEqual([100, 100]);
  });

  it("starts with the stored heights and stores the new ones", () => {
    localStorage.setItem(KEY, "[120,300]");
    const { unmount } = renderList();
    expect(split.props?.defaultSizes).toEqual([120, 300]);

    act(() => split.props?.onChange?.([200, 220]));
    unmount();
    expect(localStorage.getItem(KEY)).toBe("[200,220]");
  });
});
