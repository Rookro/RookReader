/** The state a command of the reader has led to, told while the toolbar is hidden. */
export type ActionNoticeKind =
  | "bookmark-added"
  | "bookmark-removed"
  | "spread"
  | "single-page"
  | "spread-shifted"
  | "spread-reset"
  | "direction-rtl"
  | "direction-ltr";
