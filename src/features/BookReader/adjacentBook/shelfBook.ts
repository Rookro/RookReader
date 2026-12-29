const STORAGE_KEY = "reader-shelf-book";

/**
 * Keeps which book was opened from the bookshelf, so that it goes on along the bookshelf when it
 * is restored at the next start.
 *
 * @param bookId - The book's id, or null when the open book comes from elsewhere.
 */
export const rememberShelfBook = (bookId: number | null): void => {
  if (bookId === null) {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, String(bookId));
  }
};

/**
 * Tells whether a book is the one last opened from the bookshelf.
 *
 * @param bookId - The book's id.
 * @returns Whether it is.
 */
export const isShelfBook = (bookId: number): boolean =>
  localStorage.getItem(STORAGE_KEY) === String(bookId);
