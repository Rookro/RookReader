import { Box, ListItemButton, Typography } from "@mui/material";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import { useRowTooltip } from "../../../../hooks/useRowTooltip";
import { preventRightClickFocus } from "../../../../utils/preventRightClickFocus";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import { fileNameParts } from "../../utils/fileNameParts";
import PagePicture from "../PagePicture";

/** The height of a cell without a file name: 4 px above and below, the picture and the number. */
export const PAGE_CELL_HEIGHT = 164;
/** The height of the file name below the number. */
export const PAGE_CELL_NAME_HEIGHT = 15;

/** Props for {@link PageCell}. */
export interface PageCellProps {
  /** The page's index in the open book. */
  index: number;
  /** The page's file name; null for a page that has none, as in a PDF. */
  name: string | null;
  /** Whether the page is on screen in the reader. */
  selected: boolean;
  /** The cell's id, which the listbox's `aria-activedescendant` points at. */
  id: string;
  /** Whether the cell is drawn as the keyboard's active one. */
  keyboardActive: boolean;
  /** Called when the cell is clicked. */
  onClick: (index: number) => void;
}

/** A page of a comic or a PDF in the page list: its picture, number and file name. */
export const PageCell = memo(function PageCell({
  index,
  name,
  selected,
  id,
  keyboardActive,
  onClick,
}: PageCellProps) {
  const { t } = useTranslation();
  const tooltip = useRowTooltip(keyboardActive);
  const page = index + 1;
  const parts = name === null ? null : fileNameParts(name);

  return (
    <Tooltip title={name ?? ""} placement="right-start" {...tooltip}>
      <ListItemButton
        id={id}
        role="option"
        aria-label={
          name === null
            ? t("book-reader.pages-viewer.page-label", { page })
            : t("book-reader.pages-viewer.page-label-with-name", { page, name })
        }
        aria-selected={selected}
        tabIndex={-1}
        className={keyboardActive ? "Mui-focusVisible" : undefined}
        selected={selected}
        onClick={(e) => {
          releaseMouseFocus(e);
          onClick(index);
        }}
        onMouseDown={preventRightClickFocus}
        sx={{
          flexDirection: "column",
          alignItems: "stretch",
          height: "100%",
          padding: "4px",
          borderRadius: 1,
          textAlign: "center",
          // The background alone is easy to miss in a grid.
          ...(selected && {
            outline: "2px solid",
            outlineColor: "primary.main",
            outlineOffset: "-2px",
          }),
        }}
      >
        <Box sx={{ height: 140, flexShrink: 0 }}>
          <PagePicture index={index} />
        </Box>
        <Typography
          sx={{
            fontSize: 12,
            lineHeight: "16px",
            fontWeight: selected ? 700 : 400,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {page}
        </Typography>
        {parts && (
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              overflow: "hidden",
              color: "text.secondary",
              fontSize: 11,
              lineHeight: `${PAGE_CELL_NAME_HEIGHT}px`,
              whiteSpace: "pre",
            }}
          >
            <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>
              {parts.head}
            </Box>
            <Box component="span" sx={{ flexShrink: 0 }}>
              {parts.tail}
            </Box>
          </Box>
        )}
      </ListItemButton>
    </Tooltip>
  );
});
