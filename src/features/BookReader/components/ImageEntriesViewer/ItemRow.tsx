import { ListItem, ListItemButton, ListItemText } from "@mui/material";
import { type CSSProperties, memo } from "react";
import Tooltip from "../../../../components/ui/Tooltip";
import { useRowTooltip } from "../../../../hooks/useRowTooltip";
import { preventRightClickFocus } from "../../../../utils/preventRightClickFocus";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";

/**
 * Row component for a section of a novel.
 *
 * @param entry - The section's title.
 * @param index - The index of the section in the list.
 * @param selected - Whether the section is the one being read.
 * @param id - Optional id, which the listbox's `aria-activedescendant` points at.
 * @param keyboardActive - Whether the row is drawn as the keyboard's active row.
 * @param onClick - Optional callback for when the section is clicked.
 * @param style - Optional CSS style for the row.
 */
export const ItemRow = memo(function ItemRow({
  entry,
  index,
  selected,
  id,
  keyboardActive,
  onClick,
  style,
}: {
  entry: string;
  index: number;
  selected: boolean;
  id?: string;
  keyboardActive?: boolean;
  onClick?: (index: number) => void;
  style?: CSSProperties;
}) {
  const tooltip = useRowTooltip(keyboardActive === true);

  return (
    <Tooltip title={entry} placement="right-start" {...tooltip}>
      <ListItem style={style} key={index} component="div" role="none" disablePadding dense>
        <ListItemButton
          id={id}
          role="option"
          aria-selected={selected}
          tabIndex={-1}
          className={keyboardActive ? "Mui-focusVisible" : undefined}
          selected={selected}
          onClick={(e) => {
            releaseMouseFocus(e);
            onClick?.(index);
          }}
          onMouseDown={preventRightClickFocus}
          key={entry}
          sx={{ padding: "4px 8px" }}
        >
          <ListItemText primary={entry} slotProps={{ primary: { noWrap: true } }} />
        </ListItemButton>
      </ListItem>
    </Tooltip>
  );
});
