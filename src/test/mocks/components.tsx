import React, { type ComponentType, type JSX, type ReactNode } from "react";
import { vi } from "vitest";
import type { BookWithState } from "../../domain/entities";

/** Mock for scrollToRow function */
export const mockScrollToRow = vi.fn();

/** A react-window cell range. */
interface CellRange {
  rowStartIndex: number;
  rowStopIndex: number;
  columnStartIndex: number;
  columnStopIndex: number;
}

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
    rowHeight,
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
    rowHeight?: number;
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
        data-row-height={rowHeight}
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
  // Like the real Grid, it hands `gridRef` its API (with its element) once mounted, renders
  // `role="grid"` > `role="row"` > cells with `ariaAttributes`, and spreads the props that are not
  // its own after its own (so they can override them). It renders every cell and reports them all
  // as visible once mounted.
  Grid: function MockGrid({
    cellComponent: Cell,
    cellProps,
    gridRef,
    columnCount = 1,
    columnWidth: _columnWidth,
    rowCount: _rowCount,
    rowHeight: _rowHeight,
    overscanCount: _overscanCount,
    onCellsRendered,
    style: _style,
    defaultWidth,
    defaultHeight,
    defaultScrollTop,
    ...rest
  }: {
    cellComponent: ComponentType<Record<string, unknown>>;
    gridRef?: React.Ref<{ scrollToCell: typeof mockScrollToCell; element: HTMLDivElement | null }>;
    columnCount?: number;
    columnWidth?: unknown;
    rowCount?: number;
    rowHeight?: unknown;
    overscanCount?: number;
    onCellsRendered?: (visible: CellRange, all: CellRange) => void;
    style?: React.CSSProperties;
    defaultWidth?: number;
    defaultHeight?: number;
    defaultScrollTop?: number;
    cellProps: {
      books?: BookWithState[];
      items?: { type: string; data: { id: number } }[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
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
    const rows = Math.ceil(list.length / columnCount);
    React.useEffect(() => {
      if (rows > 0) {
        const range = {
          rowStartIndex: 0,
          rowStopIndex: rows - 1,
          columnStartIndex: 0,
          columnStopIndex: columnCount - 1,
        };
        onCellsRendered?.(range, range);
      }
    }, [rows, columnCount, onCellsRendered]);
    // A grid item's entity id, or a bare book's id.
    const idOf = (item: { data?: { id: number }; id?: number }) => item.data?.id ?? item.id;
    return (
      // biome-ignore lint/a11y/useSemanticElements: mirrors react-window's markup
      <div
        ref={element}
        data-testid="virtualized-grid"
        data-default-width={defaultWidth}
        data-default-height={defaultHeight}
        data-default-scroll-top={defaultScrollTop}
        aria-colcount={columnCount}
        aria-rowcount={rows}
        role="grid"
        {...rest}
      >
        {Array.from({ length: rows }, (_, row) => row).map((row) => (
          // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: mirrors react-window's markup
          <div key={row} role="row" aria-rowindex={row + 1}>
            {list.slice(row * columnCount, (row + 1) * columnCount).map((item, column) => {
              const index = row * columnCount + column;
              return (
                <div key={idOf(item)} data-testid={`book-cell-${index}`}>
                  <Cell
                    {...cellProps}
                    ariaAttributes={{ "aria-colindex": column + 1, role: "gridcell" }}
                    columnIndex={column}
                    rowIndex={row}
                    style={{}}
                    index={index}
                  />
                </div>
              );
            })}
          </div>
        ))}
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
