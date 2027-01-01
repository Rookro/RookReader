import { Chip, type SxProps, type Theme } from "@mui/material";
import { getReadableTextColor } from "../../../utils/ColorUtils";

/** Props for {@link TagChip}. */
export interface TagChipProps {
  /** The text, normally the tag's name. */
  name: string;
  /** The tag's color, in any CSS format. */
  color: string;
  /** Further styles. */
  sx?: SxProps<Theme>;
}

/** A tag's name on its color, the same wherever a tag is shown by name. */
export default function TagChip({ name, color, sx }: TagChipProps) {
  return (
    <Chip
      label={name}
      sx={[
        (theme) => ({ backgroundColor: color, color: getReadableTextColor(theme, color) }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}
