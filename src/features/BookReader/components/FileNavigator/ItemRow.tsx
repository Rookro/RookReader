import AutoStoriesOutlined from "@mui/icons-material/AutoStoriesOutlined";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Folder from "@mui/icons-material/Folder";
import FolderZipOutlined from "@mui/icons-material/FolderZipOutlined";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import PictureAsPdfOutlined from "@mui/icons-material/PictureAsPdfOutlined";
import {
  Box,
  CircularProgress,
  ListItem,
  ListItemButton,
  ListItemText,
  MenuItem,
} from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { type CSSProperties, memo, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import ContextMenu, {
  type ContextMenuCloseReason,
} from "../../../../components/ui/ContextMenu/ContextMenu";
import { useContextMenuAnchor } from "../../../../components/ui/ContextMenu/useContextMenuAnchor";
import Tooltip from "../../../../components/ui/Tooltip";
import type { DirEntry } from "../../../../domain/entities";
import { useAfterCommit } from "../../../../hooks/useAfterCommit";
import { usePointedPart } from "../../../../hooks/usePointedPart";
import { useRowTooltip } from "../../../../hooks/useRowTooltip";
import { preventRightClickFocus } from "../../../../utils/preventRightClickFocus";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import { useSidePaneFocus } from "../../../SidePane/SidePaneFocusContext";
import { type EntryKind, entryKind } from "../../utils/entryKind";

/** Filled is a place, outlined is a book. */
const KIND_ICONS: Record<EntryKind, typeof Folder> = {
  folder: Folder,
  archive: FolderZipOutlined,
  pdf: PictureAsPdfOutlined,
  epub: AutoStoriesOutlined,
  other: InsertDriveFileOutlined,
};

const fadeIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const HOVERED_ROW = ".MuiListItem-root:hover > &";

/**
 * Row component for the file navigator.
 *
 * @param entry - The directory entry to display.
 * @param index - The index of the entry in the list.
 * @param selected - Whether the entry is selected.
 * @param id - Optional id, which the listbox's `aria-activedescendant` points at.
 * @param keyboardActive - Whether the row is drawn as the keyboard's active row.
 * @param onClick - Optional callback for when the entry is clicked.
 * @param onBrowse - Optional callback for when the button that enters an archive is clicked.
 * @param onEnter - Optional callback for when the menu's entry that enters it is chosen.
 * @param onOpenAsBook - Optional callback for when the menu's entry that opens it is chosen.
 * @param registerMenu - Optional registration of the row's menu opener, for the context-menu key.
 * @param isBusy - Whether the folder is being looked into; shows a spinner after a moment.
 * @param style - Optional CSS style for the row.
 */
export const ItemRow = memo(function ItemRow({
  entry,
  index,
  selected,
  id,
  keyboardActive,
  onClick,
  onBrowse,
  onEnter,
  onOpenAsBook,
  registerMenu,
  isBusy,
  style,
}: {
  entry: DirEntry;
  index: number;
  selected: boolean;
  id?: string;
  keyboardActive?: boolean;
  onClick?: (e: React.MouseEvent<HTMLElement>, entry: DirEntry) => void;
  onBrowse?: (e: React.MouseEvent<HTMLElement>, entry: DirEntry) => void;
  onEnter?: (entry: DirEntry) => void;
  onOpenAsBook?: (entry: DirEntry) => void;
  registerMenu?: (key: string, openAt: (row: HTMLElement) => void) => () => void;
  isBusy?: boolean;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  const { anchor: contextMenu, open: handleContextMenu, openAt, close } = useContextMenuAnchor();
  const { requestPanelFocus } = useSidePaneFocus();
  const afterCommit = useAfterCommit();
  const fromKeyboard = contextMenu?.fromKeyboard === true;
  const kind = entryKind(entry);
  const KindIcon = KIND_ICONS[kind];

  useEffect(() => registerMenu?.(entry.name, openAt), [registerMenu, entry.name, openAt]);

  const handleMenuClosed = useCallback(
    (reason: ContextMenuCloseReason) => {
      close();
      if (fromKeyboard && (reason === "escapeKeyDown" || reason === "tabKeyDown")) {
        afterCommit(() => requestPanelFocus("active"));
      }
    },
    [close, fromKeyboard, afterCommit, requestPanelFocus],
  );
  const menuItem = (label: string, act?: (entry: DirEntry) => void) => (
    <MenuItem
      key={label}
      onClick={() => {
        close();
        act?.(entry);
      }}
    >
      {label}
    </MenuItem>
  );

  // One tooltip for both: a second one on the button would open together with the name's.
  const tooltip = useRowTooltip(keyboardActive === true);
  const { part, isPointerIn, onMouseOver, onMouseLeave } = usePointedPart("data-row-part");
  // The keyboard's tooltip stays open when the pointer leaves, and goes back to the name.
  const isOnBrowse = part !== null && (isPointerIn || !keyboardActive);
  // A closing tooltip keeps what it was shown with.
  const [saysBrowse, setSaysBrowse] = useState(isOnBrowse);
  if (tooltip.open && saysBrowse !== isOnBrowse) {
    setSaysBrowse(isOnBrowse);
  }

  return (
    <Box component="div" onContextMenu={handleContextMenu}>
      <Tooltip
        title={saysBrowse ? t("book-reader.file-navigator.menu.browse-folders") : entry.name}
        placement="right-start"
        {...tooltip}
      >
        <ListItem
          style={style}
          key={index}
          component="div"
          role="none"
          disablePadding
          dense
          onMouseOver={onMouseOver}
          onMouseLeave={onMouseLeave}
          sx={{ position: "relative" }}
        >
          <ListItemButton
            id={id}
            role="option"
            aria-selected={selected}
            tabIndex={-1}
            className={keyboardActive ? "Mui-focusVisible" : undefined}
            selected={selected}
            onClick={(e) => {
              releaseMouseFocus(e);
              onClick?.(e, entry);
            }}
            onMouseDown={preventRightClickFocus}
            key={entry.name}
            sx={{
              padding: "4px 8px",
              // Room for the spinner, once it shows.
              ...(isBusy && { paddingRight: "36px", transition: "padding-right 0s 200ms" }),
              ...(kind === "archive" && {
                [HOVERED_ROW]: { paddingRight: "36px" },
                // The row stays highlighted while the pointer is on the button beside it.
                ".MuiListItem-root:hover > &:not(.Mui-selected)": { bgcolor: "action.hover" },
              }),
            }}
          >
            <KindIcon fontSize="small" sx={{ color: "text.secondary", marginRight: 1 }} />
            <ListItemText primary={entry.name} slotProps={{ primary: { noWrap: true } }} />
          </ListItemButton>
          {kind === "archive" && (
            // Beside the row's button, so that a press here let go on the row opens no book. It is
            // no button: the list keeps the keyboard, which has `ArrowRight` and the menu.
            <Box
              data-testid="browse-button"
              data-row-part="browse"
              onClick={(e) => {
                releaseMouseFocus(e);
                onBrowse?.(e, entry);
              }}
              onMouseDown={preventRightClickFocus}
              sx={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                width: 36,
                display: "none",
                placeItems: "center",
                cursor: "pointer",
                color: "text.secondary",
                [HOVERED_ROW]: { display: "grid" },
                "&:hover": { color: "text.primary", bgcolor: "action.hover" },
              }}
            >
              <ChevronRight fontSize="small" />
            </Box>
          )}
          {isBusy && (
            <Box
              aria-hidden
              sx={{
                position: "absolute",
                right: 0,
                display: "flex",
                p: 1,
                pointerEvents: "none",
                // A folder that answers quickly shows no spinner.
                animation: `${fadeIn} 100ms 200ms both`,
              }}
            >
              <CircularProgress size={16} />
            </Box>
          )}
        </ListItem>
      </Tooltip>
      {/* On Linux the menu opens on the press, while the search box may still have the focus;
          giving that back would keep the keys from the reader. */}
      <ContextMenu anchor={contextMenu} onClose={handleMenuClosed} disableRestoreFocus>
        {kind === "folder"
          ? [
              menuItem(t("book-reader.file-navigator.menu.open-folder"), onEnter),
              menuItem(t("book-reader.file-navigator.menu.open-as-book"), onOpenAsBook),
            ]
          : kind === "archive"
            ? [
                menuItem(t("book-reader.file-navigator.menu.open-as-book"), onOpenAsBook),
                menuItem(t("book-reader.file-navigator.menu.browse-folders"), onEnter),
              ]
            : menuItem(t("book-reader.file-navigator.menu.open"), onOpenAsBook)}
      </ContextMenu>
    </Box>
  );
});
