import { List, ListItem, ListItemButton, ListItemIcon, ListItemText } from "@mui/material";
import { type ReactNode, useCallback, useImperativeHandle, useMemo, useRef } from "react";
import Tooltip from "../../../components/ui/Tooltip";
import {
  type ListFocusRequest,
  useListKeyboardNavigation,
} from "../../../hooks/useListKeyboardNavigation";
import { useRowTooltip } from "../../../hooks/useRowTooltip";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";

/** Focuses a {@link LeftPaneList}; held through its `ref`. */
export interface LeftPaneListHandle {
  /** Focuses the list on a row; false when it has no rows. */
  focusList(request: ListFocusRequest): boolean;
}

/** One row of a {@link LeftPaneList}. */
export interface LeftPaneRow<K extends string | number> {
  key: K;
  name: string;
  icon: ReactNode;
}

/** Props for {@link LeftPaneList}. */
export interface LeftPaneListProps<K extends string | number> {
  /** Receives the handle that focuses the list. */
  ref?: React.Ref<LeftPaneListHandle>;
  /** The listbox's accessible name. */
  label: string;
  /** The rows in display order. */
  rows: readonly LeftPaneRow<K>[];
  /** The chosen row, or null. */
  currentKey: K | null;
  /** Chooses a row: a click, Enter or Space. */
  onChoose: (key: K) => void;
  /** The menu key or Shift+F10 on a row, once it is rendered. */
  onOpenMenu?: (key: K, row: HTMLElement) => void;
  /** A right-click on a row. */
  onRowContextMenu?: (key: K, e: React.MouseEvent) => void;
  /** The last row went while the list had the focus. */
  onBecameEmpty?: () => void;
}

interface RowProps {
  id: string;
  name: string;
  icon: ReactNode;
  selected: boolean;
  keyboardActive: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

function Row({ id, name, icon, selected, keyboardActive, onClick, onContextMenu }: RowProps) {
  const tooltip = useRowTooltip(keyboardActive);
  return (
    <Tooltip title={name} placement="right-start" {...tooltip}>
      <ListItem role="none" disablePadding>
        <ListItemButton
          id={id}
          role="option"
          tabIndex={-1}
          aria-selected={selected}
          selected={selected}
          // Rows never take DOM focus (aria-activedescendant), so the keyboard's row is marked by hand.
          className={keyboardActive ? "Mui-focusVisible" : undefined}
          // The list keeps the focus; a row never takes it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          onContextMenu={onContextMenu}
        >
          <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>{icon}</ListItemIcon>
          <ListItemText primary={name} slotProps={{ primary: { noWrap: true } }} />
        </ListItemButton>
      </ListItem>
    </Tooltip>
  );
}

/**
 * A left-pane list (collections or tags) as a keyboard listbox: the list keeps the focus and
 * points at its active row. A list without rows is not rendered, so it is not a Tab stop.
 */
export default function LeftPaneList<K extends string | number>({
  ref,
  label,
  rows,
  currentKey,
  onChoose,
  onOpenMenu,
  onRowContextMenu,
  onBecameEmpty,
}: LeftPaneListProps<K>) {
  const { isKeyboardInUse } = useBookshelfKeyboard();
  const listRef = useRef<HTMLUListElement>(null);
  const rowKeys = useMemo(() => rows.map((row) => row.key), [rows]);

  const scrollToIndex = useCallback((index: number) => {
    listRef.current?.children[index]?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const pageSize = useCallback(() => {
    const list = listRef.current;
    const rowHeight = (list?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
    return list && rowHeight > 0 ? Math.max(1, Math.floor(list.clientHeight / rowHeight)) : 1;
  }, []);

  const open = useCallback((key: K) => onChoose(key), [onChoose]);

  const nav = useListKeyboardNavigation({
    rowKeys,
    currentKey,
    label,
    scrollToIndex,
    pageSize,
    onOpen: open,
    onOpenMenu,
    onBecameEmpty,
    isKeyboardInUse,
    activateOnSpace: true,
    releasePointerFocus: false,
  });
  const { focusList } = nav;
  useImperativeHandle(ref, () => ({ focusList }), [focusList]);

  if (rows.length === 0) {
    return null;
  }
  return (
    <List ref={listRef} dense {...nav.listProps} sx={{ flexGrow: 1, overflow: "auto" }}>
      {rows.map((row, i) => (
        <Row
          key={row.key}
          id={nav.rowId(i)}
          name={row.name}
          icon={row.icon}
          selected={row.key === currentKey}
          keyboardActive={nav.isKeyboardActive(i)}
          onClick={() => {
            onChoose(row.key);
            focusList({ rowKey: row.key });
          }}
          onContextMenu={onRowContextMenu && ((e) => onRowContextMenu(row.key, e))}
        />
      ))}
    </List>
  );
}
