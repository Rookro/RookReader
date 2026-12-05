import React, { type ComponentType, type JSX, type ReactNode } from "react";
import { vi } from "vitest";
import type { BookWithState } from "../../domain/entities";

/** Mock for scrollToRow function */
export const mockScrollToRow = vi.fn();

/** Mock for the grid's scrollToCell function */
export const mockScrollToCell = vi.fn();

// Mock react-window
vi.mock("react-window", () => ({
  // Like the real List, it hands `listRef` its API once mounted and spreads the props that are
  // not its own onto its element. It never calls `onRowsRendered`, so every row counts as rendered.
  List: function MockList({
    rowComponent: Row,
    rowProps,
    rowCount,
    rowHeight: _rowHeight,
    overscanCount: _overscanCount,
    listRef,
    onRowsRendered: _onRowsRendered,
    defaultHeight,
    defaultScrollOffset,
    ...rest
  }: {
    rowComponent: ComponentType<Record<string, unknown>>;
    rowProps: Record<string, unknown>;
    rowCount: number;
    rowHeight?: unknown;
    overscanCount?: unknown;
    listRef?: React.Ref<{ scrollToRow: typeof mockScrollToRow; element: HTMLDivElement | null }>;
    onRowsRendered?: unknown;
    defaultHeight?: number;
    defaultScrollOffset?: number;
  } & React.HTMLAttributes<HTMLDivElement>) {
    // Like the real List: its element is state, so an API handed out before an unmount still
    // returns the detached element, and the API with the element comes one render after mount.
    const [element, setElement] = React.useState<HTMLDivElement | null>(null);
    // Like the real List, it reads its height and offset only when it mounts.
    const [mountedHeight] = React.useState(defaultHeight);
    const [mountedScrollOffset] = React.useState(defaultScrollOffset);
    React.useImperativeHandle(
      listRef,
      () => ({
        scrollToRow: mockScrollToRow,
        get element() {
          return element;
        },
      }),
      [element],
    );
    return (
      <div
        ref={setElement}
        data-testid="virtualized-list"
        data-default-height={mountedHeight}
        data-default-scroll-offset={mountedScrollOffset}
        {...rest}
      >
        {Array.from({ length: rowCount }, (_, index) => index).map((value, index) => (
          <div key={value} data-testid={`row-wrapper-${index}`}>
            <Row index={index} style={{}} {...rowProps} isScrolling={false} />
          </div>
        ))}
      </div>
    );
  },
  // Like the real Grid, it hands `gridRef` its API (with its element) once mounted.
  Grid: function MockGrid({
    cellComponent: Cell,
    cellProps,
    gridRef,
    defaultWidth,
    defaultHeight,
    defaultScrollTop,
  }: {
    cellComponent: ComponentType<Record<string, unknown>>;
    gridRef?: React.Ref<{ scrollToCell: typeof mockScrollToCell; element: HTMLDivElement | null }>;
    defaultWidth?: number;
    defaultHeight?: number;
    defaultScrollTop?: number;
    cellProps: {
      books?: BookWithState[];
      items?: { type: string; data: { id: number } }[];
      [key: string]: unknown;
    };
  }) {
    const element = React.useRef<HTMLDivElement>(null);
    React.useImperativeHandle(
      gridRef,
      () => ({
        scrollToCell: mockScrollToCell,
        get element() {
          return element.current;
        },
      }),
      [],
    );
    const list = cellProps.items ?? cellProps.books ?? [];
    return (
      <div
        ref={element}
        data-testid="virtualized-grid"
        data-default-width={defaultWidth}
        data-default-height={defaultHeight}
        data-default-scroll-top={defaultScrollTop}
      >
        {list.map((item, index: number) => {
          const id =
            typeof item === "object" && item !== null && "type" in item && item.type === "series"
              ? (item as { data: { id: number } }).data.id
              : ((item as { data?: { id: number }; id?: number }).data?.id ??
                (item as { id: number }).id);
          return (
            <div key={id} data-testid={`book-cell-${index}`}>
              <Cell columnIndex={index} rowIndex={0} style={{}} {...cellProps} index={index} />
            </div>
          );
        })}
      </div>
    );
  },
  // As in react-window, the list is null until the List has mounted.
  useListCallbackRef: (initial: unknown) => React.useState(initial),
  // As in react-window, the grid is null until the Grid has mounted. A `vi.fn`, so a test
  // can stand in another grid.
  useGridCallbackRef: vi.fn((initial: unknown) => React.useState(initial)),
}));

// Mock allotment
vi.mock("allotment", () => {
  const Allotment = ({
    children,
    onChange,
    defaultSizes,
  }: {
    children: ReactNode;
    onChange?: (sizes: number[]) => void;
    defaultSizes?: number[];
  }): JSX.Element => {
    React.useEffect(() => {
      if (onChange && defaultSizes) {
        onChange(defaultSizes);
      } else if (onChange) {
        // Fallback for tests that don't provide defaultSizes but expect a change event
        onChange([100, 900]);
      }
    }, [onChange, defaultSizes]);

    return <div data-testid="allotment">{children}</div>;
  };
  const Pane = ({ children }: { children: ReactNode }): JSX.Element => (
    <div data-testid="allotment-pane">{children}</div>
  );
  Pane.displayName = "Pane";
  return {
    Allotment: Object.assign(Allotment, { Pane, displayName: "Allotment" }),
  };
});
