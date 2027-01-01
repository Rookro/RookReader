import SvgIcon, { type SvgIconProps } from "@mui/material/SvgIcon";

/** Three books on a board, the last one leaning, so that they do not look like columns. */
const PATH =
  "M2 19H22V21H2ZM3 5H7V17.5H3ZM8.5 3H12.5V17.5H8.5ZM14.2 6.9L17.9 5.6L22 16.4L18.2 17.7Z";

/**
 * Icon of the bookshelf. Material has only a storage rack and stacked sheets; an open book stands
 * for reading in this app.
 *
 * @param props - MUI's icon props.
 */
export default function BookshelfIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props} data-testid="Bookshelf">
      <path d={PATH} />
    </SvgIcon>
  );
}
