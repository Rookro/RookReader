/** How many characters of a name's end stay visible, e.g. `001.jpg`. */
const TAIL_LENGTH = 7;

/**
 * Splits a file name so that its end can be kept while the rest is cut: the number of a page
 * usually stands there.
 *
 * @param name - The file name.
 * @returns The part that may be cut, and the last characters; joined they are the name.
 */
export const fileNameParts = (name: string): { head: string; tail: string } => {
  // Characters, not UTF-16 units, so none is split in half.
  const characters = Array.from(name);
  return {
    head: characters.slice(0, -TAIL_LENGTH).join(""),
    tail: characters.slice(-TAIL_LENGTH).join(""),
  };
};
