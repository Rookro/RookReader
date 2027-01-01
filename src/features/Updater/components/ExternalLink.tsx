import { Link } from "@mui/material";
import type React from "react";
import { isOpenableUrl, openExternalUrl } from "../../../utils/externalUrl";

/**
 * A Markdown link that opens in the default browser or mail app.
 *
 * A plain `<a>` would navigate the app window itself, with no way back. Links with any
 * other scheme, or relative ones, render as plain text.
 *
 * @param props - The anchor attributes from the Markdown renderer; only `href` and
 *   `children` are used.
 */
export default function ExternalLink({
  href,
  children,
}: React.AnchorHTMLAttributes<HTMLAnchorElement>): React.ReactElement {
  if (!isOpenableUrl(href)) {
    return <>{children}</>;
  }

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    openExternalUrl(href);
  };

  return (
    <Link href={href} onClick={handleClick}>
      {children}
    </Link>
  );
}
