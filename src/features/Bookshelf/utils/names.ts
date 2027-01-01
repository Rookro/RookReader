/**
 * Whether another item already has a name. Names are compared as the database compares them,
 * so upper and lower case differ, but spaces around a name do not count.
 *
 * @param name - The name to look for.
 * @param items - The items of one kind: collections, tags or series.
 * @param editedId - The item being edited, which may keep its name.
 * @returns Whether an item other than `editedId` has the name.
 */
export function isNameTaken(
  name: string,
  items: readonly { id: number; name: string }[],
  editedId?: number,
): boolean {
  const trimmed = name.trim();
  return items.some((item) => item.id !== editedId && item.name.trim() === trimmed);
}
