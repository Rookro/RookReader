import { Box, ListItem, ListItemButton, ListItemText, MenuItem, Typography } from "@mui/material";
import { memo, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import ContextMenu, {
  type ContextMenuCloseReason,
} from "../../../../components/ui/ContextMenu/ContextMenu";
import { useContextMenuAnchor } from "../../../../components/ui/ContextMenu/useContextMenuAnchor";
import Tooltip from "../../../../components/ui/Tooltip";
import type { Bookmark } from "../../../../domain/entities";
import { useAfterCommit } from "../../../../hooks/useAfterCommit";
import { useRowTooltip } from "../../../../hooks/useRowTooltip";
import { useAppSelector } from "../../../../store/store";
import { preventRightClickFocus } from "../../../../utils/preventRightClickFocus";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import PictureRowContent from "../../../SidePane/components/PictureRowContent";
import { useSidePaneFocus } from "../../../SidePane/SidePaneFocusContext";
import PagePicture from "../PagePicture";

/** The box of a page's picture, larger than a cover's, so that scenes can be told apart. */
const PICTURE_SIZE = { width: 60, height: 84 };
/** The height of a row with a picture. */
const PICTURE_ROW_HEIGHT = 94;

/**
 * Row component for the bookmark viewer.
 *
 * @param bookmark - The bookmark to display.
 * @param id - Optional id, which the listbox's `aria-activedescendant` points at.
 * @param keyboardActive - Whether the row is drawn as the keyboard's active row.
 * @param showsPicture - Whether the row shows the bookmarked page; a novel has no pages to show.
 * @param onJump - Callback invoked to navigate to the bookmark.
 * @param onRename - Callback invoked to start renaming the bookmark, told whether Rename was
 *   chosen with the keyboard.
 * @param onRemove - Callback invoked to delete the bookmark.
 * @param registerMenu - Optional registration of the row's menu opener, for the context-menu key.
 */
export const ItemRow = memo(function ItemRow({
  bookmark,
  id,
  keyboardActive,
  showsPicture,
  onJump,
  onRename,
  onRemove,
  registerMenu,
}: {
  bookmark: Bookmark;
  id?: string;
  keyboardActive?: boolean;
  showsPicture: boolean;
  onJump: (bookmark: Bookmark) => void;
  onRename: (bookmark: Bookmark, byKeyboard: boolean) => void;
  onRemove: (bookmark: Bookmark) => void;
  registerMenu?: (key: number, openAt: (row: HTMLElement) => void) => () => void;
}) {
  const { t } = useTranslation();
  const { anchor: contextMenu, open: handleContextMenu, openAt, close } = useContextMenuAnchor();
  const { requestPanelFocus, returnToReader } = useSidePaneFocus();
  const afterCommit = useAfterCommit();
  const fromKeyboard = contextMenu?.fromKeyboard === true;
  const tooltip = useRowTooltip(keyboardActive === true);

  useEffect(() => registerMenu?.(bookmark.id, openAt), [registerMenu, bookmark.id, openAt]);

  const handleMenuClosed = useCallback(
    (reason: ContextMenuCloseReason) => {
      close();
      if (fromKeyboard && (reason === "escapeKeyDown" || reason === "tabKeyDown")) {
        afterCommit(() => requestPanelFocus("active"));
      }
    },
    [close, fromKeyboard, afterCommit, requestPanelFocus],
  );

  const handleJumpClicked = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      close();
      if (fromKeyboard && e.detail === 0) {
        returnToReader();
      }
      onJump(bookmark);
    },
    [onJump, bookmark, close, fromKeyboard, returnToReader],
  );

  const handleRenameClicked = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      close();
      onRename(bookmark, fromKeyboard && e.detail === 0);
    },
    [onRename, bookmark, close, fromKeyboard],
  );

  const handleRemoveClicked = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      close();
      onRemove(bookmark);
      if (fromKeyboard && e.detail === 0) {
        afterCommit(() => requestPanelFocus("active"));
      }
    },
    [onRemove, bookmark, close, fromKeyboard, afterCommit, requestPanelFocus],
  );

  // A novel's bookmark counts sections, not pages, so its section is named instead.
  const sectionName = useAppSelector((state) =>
    showsPicture ? undefined : state.reader.entries[bookmark.pageIndex],
  );
  const place = showsPicture
    ? t("book-reader.bookmark-viewer.page-caption", { page: bookmark.pageIndex + 1 })
    : sectionName;
  // A bookmark is named after its place until it is renamed.
  const caption = place === bookmark.name ? undefined : place;

  return (
    <Box component="div" onContextMenu={handleContextMenu}>
      <Tooltip
        title={
          <>
            <Typography variant="inherit">{bookmark.name}</Typography>
            {/* A page's number is short enough to be seen in the row. */}
            {!showsPicture && caption && <Typography variant="inherit">{caption}</Typography>}
          </>
        }
        placement="right-start"
        {...tooltip}
      >
        <ListItem component="div" role="none" disablePadding dense>
          <ListItemButton
            id={id}
            role="option"
            aria-selected={false}
            tabIndex={-1}
            className={keyboardActive ? "Mui-focusVisible" : undefined}
            onClick={(e) => {
              releaseMouseFocus(e);
              handleJumpClicked(e);
            }}
            onMouseDown={preventRightClickFocus}
            sx={{ padding: "4px 8px", ...(showsPicture && { height: PICTURE_ROW_HEIGHT }) }}
          >
            {showsPicture ? (
              <PictureRowContent
                picture={<PagePicture index={bookmark.pageIndex} />}
                pictureSize={PICTURE_SIZE}
                title={bookmark.name}
                captionStart={caption ?? ""}
                captionEnd=""
                share={null}
              />
            ) : (
              <ListItemText
                primary={bookmark.name}
                secondary={caption}
                slotProps={{
                  primary: { noWrap: true },
                  secondary: { variant: "caption", noWrap: true },
                }}
              />
            )}
          </ListItemButton>
        </ListItem>
      </Tooltip>
      {/* On Linux the menu opens on the press, while a text field may still have the focus;
          giving that back would keep the keys from the reader. */}
      <ContextMenu anchor={contextMenu} onClose={handleMenuClosed} disableRestoreFocus>
        <MenuItem onClick={handleJumpClicked}>
          {t("book-reader.bookmark-viewer.menu.jump")}
        </MenuItem>
        <MenuItem onClick={handleRenameClicked}>
          {t("book-reader.bookmark-viewer.menu.rename")}
        </MenuItem>
        <MenuItem onClick={handleRemoveClicked}>
          {t("book-reader.bookmark-viewer.menu.remove")}
        </MenuItem>
      </ContextMenu>
    </Box>
  );
});
