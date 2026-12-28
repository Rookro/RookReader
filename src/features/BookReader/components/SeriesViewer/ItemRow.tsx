import { ListItem, ListItemButton, Typography } from "@mui/material";
import { type CSSProperties, memo } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import type { BookWithState } from "../../../../domain/entities";
import { useRowTooltip } from "../../../../hooks/useRowTooltip";
import { preventRightClickFocus } from "../../../../utils/preventRightClickFocus";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import { useBookRowTexts } from "../../hooks/useBookRowTexts";
import BookRowContent from "../BookRowContent";

/** Props for {@link ItemRow}. */
export interface ItemRowProps {
  /** The volume the row stands for. */
  book: BookWithState;
  /** Whether it is the open volume. */
  selected: boolean;
  /** The row's id, which the listbox's `aria-activedescendant` points at. */
  id: string;
  /** Whether the row is drawn as the keyboard's active row. */
  keyboardActive: boolean;
  /** Called when the row is clicked. */
  onClick: (book: BookWithState) => void;
  /** The place of the row in the list. */
  style: CSSProperties;
}

/** A volume in the series viewer. */
export const ItemRow = memo(function ItemRow({
  book,
  selected,
  id,
  keyboardActive,
  onClick,
  style,
}: ItemRowProps) {
  const { t } = useTranslation();
  const { position, lastOpened } = useBookRowTexts(book);
  const tooltip = useRowTooltip(keyboardActive);

  return (
    <Tooltip
      title={
        <>
          <Typography variant="inherit">{book.filePath}</Typography>
          {lastOpened !== null && <Typography variant="inherit">{lastOpened}</Typography>}
        </>
      }
      placement="right-start"
      {...tooltip}
    >
      <ListItem style={style} component="div" role="none" disablePadding dense>
        <ListItemButton
          id={id}
          role="option"
          aria-label={
            position === null
              ? book.displayName
              : t("book-reader.series-viewer.row-label", { title: book.displayName, position })
          }
          aria-selected={selected}
          tabIndex={-1}
          className={keyboardActive ? "Mui-focusVisible" : undefined}
          selected={selected}
          onClick={(e) => {
            releaseMouseFocus(e);
            onClick(book);
          }}
          onMouseDown={preventRightClickFocus}
          sx={{ height: "100%", padding: "4px 8px" }}
        >
          <BookRowContent book={book} />
        </ListItemButton>
      </ListItem>
    </Tooltip>
  );
});
