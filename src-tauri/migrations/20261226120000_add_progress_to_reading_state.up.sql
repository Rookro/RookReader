-- How much of an EPUB novel's text has been read, from 0 to 1. Beside the CFI because it is
-- written with it. NULL for comics, whose page index says it, and for novels last read
-- before this migration.
ALTER TABLE reading_state ADD COLUMN progress REAL;

-- Rebuilt rather than altered: SQLite has no CREATE OR REPLACE VIEW.
DROP VIEW IF EXISTS book_with_state_view;
CREATE VIEW book_with_state_view AS
SELECT
    b.id,
    b.file_path,
    b.item_type,
    b.display_name,
    b.total_pages,
    b.series_id,
    b.series_order,
    b.thumbnail_path,
    b.created_at,
    b.is_spread_shifted,
    b.landscape_bits,
    b.reading_direction,
    r.last_read_page_index,
    r.last_opened_at,
    r.cfi,
    r.progress,
    CAST((SELECT GROUP_CONCAT(tag_id) FROM book_tags WHERE book_id = b.id) AS TEXT) AS tag_ids_str
FROM books b
LEFT JOIN reading_state r ON b.id = r.book_id;

-- A novel has no pages. Its total_pages used to be its image count, which the bookshelf took
-- for a page count. Only novels have a CFI; the others are corrected when they are opened.
UPDATE books SET total_pages = 0
WHERE id IN (SELECT book_id FROM reading_state WHERE cfi IS NOT NULL);
