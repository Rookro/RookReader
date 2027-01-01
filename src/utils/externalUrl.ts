import { error } from "@tauri-apps/plugin-log";
import { openUrl } from "@tauri-apps/plugin-opener";

const OPENABLE_PROTOCOLS = ["http:", "https:", "mailto:"];

/**
 * Whether `href` is a full web or mail address, the only kinds opened outside the app.
 *
 * @param href - The address, as written in a link.
 * @returns `false` for any other scheme, a relative address, or none.
 */
export function isOpenableUrl(href: string | null | undefined): href is string {
  if (!href) {
    return false;
  }
  try {
    return OPENABLE_PROTOCOLS.includes(new URL(href).protocol);
  } catch {
    return false;
  }
}

/**
 * Opens a web or mail address in the default browser or mail app. A failure is logged.
 *
 * @param href - An address {@link isOpenableUrl} accepts.
 */
export function openExternalUrl(href: string): void {
  openUrl(href).catch((e) => {
    error(`Failed to open the link ${href}: ${e}`);
  });
}
