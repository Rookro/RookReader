//! The image cache shared by every open book.

use std::sync::{Arc, RwLock};

use mini_moka::sync::ConcurrentCacheExt;

use crate::{
    image::types::Image,
    page::pipeline::{Fit, Rendered, Shape},
};

/// How many pages' shapes are remembered, about 17 MB at most: far more pages than the
/// default 1 GiB image cache holds, though a very large cache of small pages can hold
/// more. A page whose shape was evicted is a miss, never a wrong page.
const SHAPE_CAPACITY: u64 = 65_536;

/// One page of one book.
///
/// The book id is part of it because the cache outlives any one book: entry names
/// collide across archives — every book has an `0001.jpg` — so a key without it would
/// serve one book's page for another's.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct PageKey {
    book_id: String,
    entry: String,
}

impl PageKey {
    fn new(book_id: &str, entry: &str) -> Self {
        Self {
            book_id: book_id.to_string(),
            entry: entry.to_string(),
        }
    }
}

/// A page as it came out at one size.
///
/// Keyed by the size rather than the box it was fitted into: a tall page comes out the
/// same in any box of the same height, so a window that changes only its width is
/// served what it already has.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct CacheKey {
    page: PageKey,
    size: (u32, u32),
}

/// What is remembered of a page beside its images.
#[derive(Debug, Clone, Copy)]
struct Known {
    /// What decides its size in any box.
    shape: Shape,
    /// The size it was stored at last.
    latest: (u32, u32),
}

/// The pages themselves, weighed by whoever builds the cache.
pub type Pages = mini_moka::sync::Cache<CacheKey, Arc<Image>>;

/// The pages every book has rendered, and the shape each was rendered from.
///
/// One value, so the two are always replaced and emptied together: pages kept past a
/// rendering change would be served, and a shape kept past one could pair with a page
/// read after it.
#[derive(Clone)]
pub struct Cache {
    pages: Pages,
    shapes: mini_moka::sync::Cache<PageKey, Known>,
    /// Monotonic generation bumped by [`Cache::invalidate_all`]. Held as a shared
    /// `RwLock` across inserts (read) and invalidations (write) so an in-flight worker
    /// from an older rendering generation can never insert after an invalidation lands.
    generation: Arc<RwLock<u64>>,
}

impl Cache {
    /// A cache of `pages`, with room for [`SHAPE_CAPACITY`] shapes beside them.
    pub fn new(pages: Pages) -> Self {
        Self {
            pages,
            shapes: mini_moka::sync::Cache::new(SHAPE_CAPACITY),
            generation: Arc::new(RwLock::new(0)),
        }
    }

    /// Returns the cache's current invalidation generation.
    ///
    /// # Returns
    ///
    /// The monotonic generation counter bumped on every [`Cache::invalidate_all`].
    pub fn generation(&self) -> u64 {
        *self.generation.read().unwrap_or_else(|e| e.into_inner())
    }

    /// The page as it comes out in `fit`, if it has come out at that size before.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book's identifier.
    /// * `entry` - The entry name within the book.
    /// * `fit` - The box the caller would render the page into.
    ///
    /// # Returns
    ///
    /// `None` for a page never read, or a box no size can be predicted for.
    pub fn get(&self, book_id: &str, entry: &str, fit: Fit) -> Option<Arc<Image>> {
        let page = PageKey::new(book_id, entry);
        let size = self.shapes.get(&page)?.shape.output_size(fit)?;
        self.pages.get(&CacheKey { page, size })
    }

    /// The page at the size it was stored at last, whatever box that was for.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book's identifier.
    /// * `entry` - The entry name within the book.
    ///
    /// # Returns
    ///
    /// `None` for a page never read, or one that has left the cache.
    pub fn latest(&self, book_id: &str, entry: &str) -> Option<Arc<Image>> {
        let page = PageKey::new(book_id, entry);
        let size = self.shapes.get(&page)?.latest;
        self.pages.get(&CacheKey { page, size })
    }

    /// Stores a page under the size it came out at, then its shape, so a caller woken
    /// after this finds both.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book's identifier.
    /// * `entry` - The entry name within the book.
    /// * `rendered` - The page and its shape, from [`crate::page::pipeline::Pipeline::page`].
    pub fn put(&self, book_id: &str, entry: &str, rendered: &Rendered) {
        let _gen = self.generation.read().unwrap_or_else(|e| e.into_inner());
        self.insert_unlocked(book_id, entry, rendered);
    }

    /// Stores a page only if the cache has not been invalidated since `expected_generation`.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book's identifier.
    /// * `entry` - The entry name within the book.
    /// * `rendered` - The page and its shape, from [`crate::page::pipeline::Pipeline::page`].
    /// * `expected_generation` - The generation returned by [`Cache::generation`] before decoding started.
    ///
    /// # Returns
    ///
    /// `true` if the entry was inserted, or `false` if [`Cache::invalidate_all`] ran since
    /// `expected_generation`.
    pub fn put_if_current(
        &self,
        book_id: &str,
        entry: &str,
        rendered: &Rendered,
        expected_generation: u64,
    ) -> bool {
        let gen = self.generation.read().unwrap_or_else(|e| e.into_inner());
        if *gen != expected_generation {
            return false;
        }
        self.insert_unlocked(book_id, entry, rendered);
        true
    }

    /// Inserts `rendered`'s image and shape while the caller holds `self.generation` (read).
    fn insert_unlocked(&self, book_id: &str, entry: &str, rendered: &Rendered) {
        let page = PageKey::new(book_id, entry);
        let size = (rendered.image.width, rendered.image.height);
        self.pages.insert(
            CacheKey {
                page: page.clone(),
                size,
            },
            rendered.image.clone(),
        );
        // A pass-through never looks for frames, so it must not undo a page found fixed.
        // Two workers racing can still do so; that costs a read, never a wrong page.
        let shape = match (rendered.shape, self.shapes.get(&page)) {
            (
                Shape::Scalable { .. },
                Some(Known {
                    shape: fixed @ Shape::Fixed { .. },
                    ..
                }),
            ) => fixed,
            (shape, _) => shape,
        };
        self.shapes.insert(
            page,
            Known {
                shape,
                latest: size,
            },
        );
    }

    /// Forgets every page and every shape, advancing the cache generation so in-flight
    /// decodes started before this call cannot repopulate the cache.
    pub fn invalidate_all(&self) {
        let mut gen = self.generation.write().unwrap_or_else(|e| e.into_inner());
        *gen += 1;
        self.pages.invalidate_all();
        self.shapes.invalidate_all();
        // Flush pending read/write ops and drop invalidated entries immediately: without
        // `sync()`, a prior `ReadOp::Hit` can rewind `last_accessed` on a re-inserted key
        // back below `valid_after`, making the fresh entry appear expired.
        self.pages.sync();
        self.shapes.sync();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::page::pipeline::{Fit, Rendered, Shape};

    fn rendered(width: u32, height: u32, shape: Shape) -> Rendered {
        Rendered {
            image: Arc::new(Image {
                data: vec![0],
                width,
                height,
            }),
            shape,
        }
    }

    fn cache() -> Cache {
        Cache::new(mini_moka::sync::Cache::new(100))
    }

    #[test]
    fn a_page_is_found_in_every_box_it_comes_out_the_same_size_in() {
        let cache = cache();
        // A 4x2 page shrunk into a box bound by its height.
        cache.put(
            "book",
            "p.png",
            &rendered(
                2,
                1,
                Shape::Scalable {
                    width: 4,
                    height: 2,
                },
            ),
        );
        assert!(cache
            .get(
                "book",
                "p.png",
                Fit {
                    width: 100,
                    height: 1
                }
            )
            .is_some());
        assert!(cache
            .get(
                "book",
                "p.png",
                Fit {
                    width: 50,
                    height: 1
                }
            )
            .is_some());
        assert!(
            cache
                .get(
                    "book",
                    "p.png",
                    Fit {
                        width: 100,
                        height: 2
                    }
                )
                .is_none(),
            "4x2 there"
        );
    }

    #[test]
    fn the_latest_page_is_the_one_stored_last_whatever_its_size() {
        let cache = cache();
        let shape = Shape::Scalable {
            width: 8,
            height: 4,
        };
        assert!(cache.latest("book", "p.png").is_none());
        cache.put("book", "p.png", &rendered(4, 2, shape));
        cache.put("book", "p.png", &rendered(2, 1, shape));

        assert_eq!(
            cache.latest("book", "p.png").map(|page| page.width),
            Some(2)
        );
        assert!(cache.latest("other", "p.png").is_none());

        cache.invalidate_all();
        assert!(cache.latest("book", "p.png").is_none());
    }

    #[test]
    fn the_latest_page_is_found_when_its_shape_stays_fixed() {
        let cache = cache();
        let fixed = Shape::Fixed {
            width: 8,
            height: 4,
        };
        let scalable = Shape::Scalable {
            width: 4,
            height: 2,
        };
        cache.put("book", "p.png", &rendered(8, 4, fixed));
        cache.put("book", "p.png", &rendered(4, 2, scalable));

        assert_eq!(
            cache.latest("book", "p.png").map(|page| page.width),
            Some(4)
        );
        assert_eq!(
            cache
                .get(
                    "book",
                    "p.png",
                    Fit {
                        width: 1,
                        height: 1
                    }
                )
                .map(|page| page.width),
            Some(8),
            "still the fixed size"
        );
    }

    #[test]
    fn two_books_with_the_same_entry_do_not_share_pages() {
        let cache = cache();
        cache.put(
            "a",
            "p.png",
            &rendered(
                4,
                2,
                Shape::Scalable {
                    width: 4,
                    height: 2,
                },
            ),
        );
        assert!(cache.get("a", "p.png", Fit::UNBOUNDED).is_some());
        assert!(cache.get("b", "p.png", Fit::UNBOUNDED).is_none());
    }

    #[test]
    fn a_pass_through_does_not_undo_a_fixed_shape() {
        let cache = cache();
        let narrow = Fit {
            width: 2,
            height: 100,
        };
        // An animation: found fixed outside a box, then passed through inside one unchecked.
        cache.put(
            "book",
            "a.gif",
            &rendered(
                4,
                2,
                Shape::Fixed {
                    width: 4,
                    height: 2,
                },
            ),
        );
        cache.put(
            "book",
            "a.gif",
            &rendered(
                4,
                2,
                Shape::Scalable {
                    width: 4,
                    height: 2,
                },
            ),
        );
        assert!(cache.get("book", "a.gif", narrow).is_some());
    }

    #[test]
    fn emptying_the_cache_forgets_the_shapes_too() {
        let cache = cache();
        let narrow = Fit {
            width: 2,
            height: 100,
        };
        cache.put(
            "book",
            "a.gif",
            &rendered(
                4,
                2,
                Shape::Fixed {
                    width: 4,
                    height: 2,
                },
            ),
        );
        cache.invalidate_all();
        cache.put(
            "book",
            "a.gif",
            &rendered(
                4,
                2,
                Shape::Scalable {
                    width: 4,
                    height: 2,
                },
            ),
        );
        // A kept `Fixed` would predict 4x2 here and find the page just stored.
        assert!(cache.get("book", "a.gif", narrow).is_none());
    }

    #[test]
    fn put_if_current_stores_when_generation_matches_and_rejects_after_invalidate_all() {
        let cache = cache();
        let gen0 = cache.generation();
        let page = rendered(
            2,
            1,
            Shape::Scalable {
                width: 4,
                height: 2,
            },
        );
        let fit = Fit {
            width: 100,
            height: 1,
        };

        assert!(cache.put_if_current("book", "p1.png", &page, gen0));
        assert!(cache.get("book", "p1.png", fit).is_some());

        cache.invalidate_all();
        assert!(cache.generation() > gen0);
        assert!(!cache.put_if_current("book", "p1.png", &page, gen0));
        assert!(cache.get("book", "p1.png", fit).is_none());
        assert!(cache.shapes.get(&PageKey::new("book", "p1.png")).is_none());

        assert!(cache.put_if_current("book", "p1.png", &page, cache.generation()));
        assert!(cache.get("book", "p1.png", fit).is_some());
    }

    #[test]
    fn clones_share_the_same_generation() {
        let cache = cache();
        let clone = cache.clone();
        let gen0 = clone.generation();
        let page = rendered(
            4,
            2,
            Shape::Scalable {
                width: 4,
                height: 2,
            },
        );

        cache.invalidate_all();
        assert!(clone.generation() > gen0);
        assert!(!clone.put_if_current("book", "p1.png", &page, gen0));
        assert!(cache.get("book", "p1.png", Fit::UNBOUNDED).is_none());
    }
}
