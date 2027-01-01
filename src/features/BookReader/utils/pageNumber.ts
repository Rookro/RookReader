/**
 * Reads a page number typed by the user, in half-width or full-width digits.
 *
 * @param input - The text typed.
 * @param count - The number of pages.
 * @returns The page from 1 to `count` that is nearest to the number, or null when the text is no
 *   number.
 */
export const parsePageNumber = (input: string, count: number): number | null => {
  const digits = input.normalize("NFKC").trim();
  return /^\d+$/.test(digits) ? Math.min(Math.max(Number(digits), 1), count) : null;
};
