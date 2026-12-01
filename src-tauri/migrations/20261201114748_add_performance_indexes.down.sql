DROP INDEX IF EXISTS idx_bookmarks_book_order;
CREATE INDEX IF NOT EXISTS idx_bookmarks_book_id
    ON bookmarks (book_id);

DROP INDEX IF EXISTS idx_books_series_id_order;
CREATE INDEX IF NOT EXISTS idx_books_series_id
    ON books (series_id);

DROP INDEX IF EXISTS idx_book_tags_tag_id;
DROP INDEX IF EXISTS idx_collection_items_collection_added;
DROP INDEX IF EXISTS idx_collection_items_book_id;
