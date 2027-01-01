import SvgIcon, { type SvgIconProps } from "@mui/material/SvgIcon";

/** Props for the SpreadShiftIcon component. */
export interface SpreadShiftIconProps extends SvgIconProps {
  /** Whether the pairs of pages are shifted by one page. */
  isShifted: boolean;
}

const PAIR_THEN_PAGE =
  "M3.5 4H14.5C15.33 4 16 4.67 16 5.5V18.5C16 19.33 15.33 20 14.5 20H3.5C2.67 20 2 19.33 2 18.5V5.5C2 4.67 2.67 4 3.5 4ZM4 6V18H8V6H4ZM10 6V18H14V6H10ZM20 6H21C21.55 6 22 6.45 22 7V17C22 17.55 21.55 18 21 18H20C19.45 18 19 17.55 19 17V7C19 6.45 19.45 6 20 6Z";
const PAGE_THEN_PAIR =
  "M3 6H4C4.55 6 5 6.45 5 7V17C5 17.55 4.55 18 4 18H3C2.45 18 2 17.55 2 17V7C2 6.45 2.45 6 3 6ZM9.5 4H20.5C21.33 4 22 4.67 22 5.5V18.5C22 19.33 21.33 20 20.5 20H9.5C8.67 20 8 19.33 8 18.5V5.5C8 4.67 8.67 4 9.5 4ZM10 6V18H14V6H10ZM16 6V18H20V6H16Z";

/**
 * Icon of the pairing of pages: a pair with the page left over beside it. Shifted by one page, the
 * page left over is on the other side.
 *
 * @param props - The pairing, and MUI's icon props.
 */
export default function SpreadShiftIcon({ isShifted, ...props }: SpreadShiftIconProps) {
  return (
    <SvgIcon {...props} data-testid={`SpreadShift-${isShifted ? "on" : "off"}`}>
      <path fillRule="evenodd" d={isShifted ? PAGE_THEN_PAIR : PAIR_THEN_PAGE} />
    </SvgIcon>
  );
}
