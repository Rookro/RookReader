import SvgIcon, { type SvgIconProps } from "@mui/material/SvgIcon";

/** Props for the SpreadIcon component. */
export interface SpreadIconProps extends SvgIconProps {
  /** Whether two pages are shown side by side. */
  isSpread: boolean;
}

const ONE_PAGE =
  "M7.5 2h9A2.5 2.5 0 0 1 19 4.5v15a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 19.5v-15A2.5 2.5 0 0 1 7.5 2ZM7 4v16h10V4ZM9 7h6v1.6H9ZM9 11h6v1.6H9ZM9 15h4v1.6H9Z";
const TWO_PAGES =
  "M3.5 3h17A2.5 2.5 0 0 1 23 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 1 18.5v-13A2.5 2.5 0 0 1 3.5 3ZM3 5v14h8V5ZM13 5v14h8V5ZM5 8h4v1.6H5ZM5 12h4v1.6H5ZM15 8h4v1.6h-4ZM15 12h4v1.6h-4Z";

/**
 * Icon of the page view: one page, or two side by side.
 *
 * The lines make the frames pages. Flat pages, as an open book would look like the neighbouring
 * ReadingDirectionIcon.
 *
 * @param props - The page view, and MUI's icon props.
 */
export default function SpreadIcon({ isSpread, ...props }: SpreadIconProps) {
  return (
    <SvgIcon {...props} data-testid={`Spread-${isSpread ? "on" : "off"}`}>
      <path fillRule="evenodd" d={isSpread ? TWO_PAGES : ONE_PAGE} />
    </SvgIcon>
  );
}
