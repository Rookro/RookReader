CREATE INDEX IF NOT EXISTS idx_collection_items_book_id
    ON collection_items (book_id, collection_id);

CREATE INDEX IF NOT EXISTS idx_collection_items_collection_added
    ON collection_items (collection_id, added_at DESC, book_id);

CREATE INDEX IF NOT EXISTS idx_book_tags_tag_id
    ON book_tags (tag_id);

DROP INDEX IF EXISTS idx_books_series_id;
CREATE INDEX IF NOT EXISTS idx_books_series_id_order
    ON books (series_id, series_order, display_name);

DROP INDEX IF EXISTS idx_bookmarks_book_id;
CREATE INDEX IF NOT EXISTS idx_bookmarks_book_order
    ON bookmarks (book_id, page_index, created_at, id);
