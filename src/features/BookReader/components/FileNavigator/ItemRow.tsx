import FolderOutlined from "@mui/icons-material/FolderOutlined";
import { Box, CircularProgress, ListItem, ListItemButton, ListItemText } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { type CSSProperties, memo } from "react";
import Tooltip from "../../../../components/ui/Tooltip";
import type { DirEntry } from "../../../../domain/entities";
import { useRowTooltip } from "../../../../hooks/useRowTooltip";
import { preventRightClickFocus } from "../../../../utils/preventRightClickFocus";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";

const fadeIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

/**
 * Row component for the file navigator.
 *
 * @param entry - The directory entry to display.
 * @param index - The index of the entry in the list.
 * @param selected - Whether the entry is selected.
 * @param id - Optional id, which the listbox's `aria-activedescendant` points at.
 * @param keyboardActive - Whether the row is drawn as the keyboard's active row.
 * @param onClick - Optional callback for when the entry is clicked.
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
  isBusy,
  style,
}: {
  entry: DirEntry;
  index: number;
  selected: boolean;
  id?: string;
  keyboardActive?: boolean;
  onClick?: (e: React.MouseEvent<HTMLDivElement>, entry: DirEntry) => void;
  isBusy?: boolean;
  style?: CSSProperties;
}) {
  const tooltip = useRowTooltip(keyboardActive === true);

  return (
    <Tooltip title={entry.name} placement="right-start" {...tooltip}>
      <ListItem
        style={style}
        key={index}
        component="div"
        role="none"
        disablePadding
        dense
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
          sx={{ padding: "4px 8px" }}
        >
          <ListItemText primary={entry.name} slotProps={{ primary: { noWrap: true } }} />
          {entry.isDirectory && <FolderOutlined fontSize="small" />}
        </ListItemButton>
        {isBusy && (
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              right: 0,
              display: "flex",
              p: 1,
              bgcolor: "background.paper",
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
  );
});
