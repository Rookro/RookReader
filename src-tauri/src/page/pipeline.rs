//! Turning a page's stored bytes or rendered pixels into the image the viewer receives,
//! at the size it is displayed at.
//!
//! This is the only place that decodes, and the only place that resamples. A
//! [`PageReader`](crate::container::traits::PageReader) yields bytes or pixels and
//! [`PageService`](super::service::PageService) decides *when* they are read; what the
//! pixels end up being is decided here, and nowhere else.
//!
//! That the resample happens here at all is the point. Left to the browser, a page is
//! scaled by a 2x2 bilinear tap below a 2x reduction — under the Nyquist limit for a
//! screentone, which is moiré. A page fitted to the viewer's own box arrives at 1:1 and
//! the browser scales nothing.

use std::{io::Cursor, sync::Arc};

use image::{
    codecs::png::PngEncoder, DynamicImage, ImageDecoder, ImageEncoder, ImageError, ImageReader,
    Limits,
};

use crate::{
    container::traits::PageData,
    error::{Error, Result},
    image::{
        resizer::{fitted_size, resize_exact, shrink_to_fit, ResizeFilter},
        thumbnail::{
            encode_thumbnail, generate_thumbnail, ThumbnailSpec, COVER, PAGE_THUMBNAIL, PREVIEW,
        },
        types::{is_animated, is_shown_by_webview, stored_orientation, Image},
    },
    settings::{LOUPE_ZOOM_MAX, LOUPE_ZOOM_MIN},
};

/// The box a page is fitted into, in pixels. `u32::MAX` on an axis means nothing bounds it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Fit {
    /// The widest the page may come out.
    pub width: u32,
    /// The tallest the page may come out.
    pub height: u32,
}

impl Fit {
    /// A box that bounds nothing: the page comes out at its own size.
    pub const UNBOUNDED: Fit = Fit {
        width: u32::MAX,
        height: u32::MAX,
    };

    /// The box the frontend draws a page into, in device pixels.
    ///
    /// # Arguments
    ///
    /// * `width` - The box's width.
    /// * `height` - The box's height.
    ///
    /// # Returns
    ///
    /// The box as a `Fit`.
    ///
    /// # Errors
    ///
    /// Returns `Error::Other` when a side is zero: nothing can be drawn there.
    pub fn slot(width: u32, height: u32) -> Result<Fit> {
        if width == 0 || height == 0 {
            return Err(Error::Other(format!(
                "A page box needs two non-zero sides, got {width}x{height}"
            )));
        }
        Ok(Fit { width, height })
    }

    /// Whether an image of this size is already inside the box.
    fn holds(self, width: u32, height: u32) -> bool {
        width <= self.width && height <= self.height
    }
}

/// What decides the size a page comes out at, in any box.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    /// Shrunk into any box it does not fit. The size is the one the inside-the-box test
    /// and the shrink both see: oriented for stored bytes, as rendered for pixels.
    Scalable {
        /// The page's width before any shrink.
        width: u32,
        /// The page's height before any shrink.
        height: u32,
    },
    /// Comes out at this size in every box: animated, or too large to decode.
    Fixed {
        /// The page's width.
        width: u32,
        /// The page's height.
        height: u32,
    },
}

impl Shape {
    /// The size [`Pipeline::page`] produces for a page of this shape in `fit`.
    ///
    /// # Returns
    ///
    /// `None` when `fit` has a zero side and the page would have to be shrunk into it,
    /// which `page` refuses.
    pub fn output_size(self, fit: Fit) -> Option<(u32, u32)> {
        match self {
            Shape::Fixed { width, height } => Some((width, height)),
            Shape::Scalable { width, height } => fitted_size(width, height, fit.width, fit.height),
        }
    }
}

/// A page ready for the viewer, and the shape that predicts its size in any other box.
#[derive(Debug, Clone)]
pub struct Rendered {
    /// The image the viewer receives.
    pub image: Arc<Image>,
    /// What the pipeline saw of the source.
    pub shape: Shape,
}

/// How a page's bytes or pixels become the image the viewer receives.
///
/// A value rather than a pair of arguments threaded through the scheduler: the scheduler
/// has no opinion about pixels. The box a page is drawn into comes with each request; the
/// rules every box goes through — the height cap, the loupe's zoom bounds — live here.
#[derive(Clone, Copy, Debug)]
pub struct Pipeline {
    /// The height past which a page is shrunk whatever its box is. `0` is no limit.
    pub max_image_height: u32,
    /// The filter used when a page is shrunk.
    pub resize_method: ResizeFilter,
}

impl Pipeline {
    /// The box a page asked for at `slot` is fitted to: the slot, under the height cap.
    ///
    /// # Arguments
    ///
    /// * `slot` - The box the page is drawn into.
    ///
    /// # Returns
    ///
    /// `slot` with its height capped by `max_image_height`.
    pub fn fit(&self, slot: Fit) -> Fit {
        Fit {
            width: slot.width,
            height: self.capped(slot.height),
        }
    }

    /// The box a page is fitted into for the loupe at `zoom`: the page's box times the
    /// zoom, so the lens draws the page at 1:1 wherever the screen does.
    ///
    /// `zoom` is clamped into the setting's bounds; NaN is taken as the minimum. At 1 this
    /// is exactly [`Pipeline::fit`], which the cache already holds.
    ///
    /// # Arguments
    ///
    /// * `slot` - The box the page is drawn into.
    /// * `zoom` - The loupe's magnification factor.
    ///
    /// # Returns
    ///
    /// The box to fit the magnified page into, capped by `max_image_height`.
    pub fn magnified_fit(&self, slot: Fit, zoom: f64) -> Fit {
        let zoom = if zoom.is_nan() {
            LOUPE_ZOOM_MIN
        } else {
            zoom.clamp(LOUPE_ZOOM_MIN, LOUPE_ZOOM_MAX)
        };
        // `as` saturates, so a huge slot at zoom 100 cannot wrap.
        let scaled = |side: u32| (side as f64 * zoom).round() as u32;
        Fit {
            width: scaled(slot.width),
            height: self.capped(scaled(slot.height)),
        }
    }

    /// `height`, brought down to `max_image_height` when one is set.
    fn capped(&self, height: u32) -> u32 {
        if self.max_image_height == 0 {
            height
        } else {
            height.min(self.max_image_height)
        }
    }

    /// Prepares one page for display: decode, fit into `fit`, re-encode.
    ///
    /// A page already inside the box is passed through untouched — no decode, no encode —
    /// so the bytes reach the viewer exactly as the archive stored them. So is an animated
    /// page whatever its size: a resample keeps one frame, and the browser scaling an
    /// animation is the lesser loss. A decoded page has no stored bytes to pass on, and a
    /// page in a format the WebView cannot show, such as TIFF, has none of use to it, so
    /// both are always written as PNG, fitted first when they are outside the box.
    ///
    /// # Arguments
    ///
    /// * `page` - The page, as the reader delivered it.
    /// * `fit` - The box to render into, from [`Pipeline::fit`] or [`Pipeline::magnified_fit`].
    ///
    /// # Returns
    ///
    /// The image, and the shape that predicts its size in any box. A page passed
    /// through because it fits is reported scalable without looking for frames, so the
    /// pass-through stays free; in a box it does not fit, that predicts a shrunk size an
    /// animation never comes out at, so the worst a wrong guess costs is a read.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the bytes are not a supported image, or the resize or the
    /// encode fails, and [`Error::PageTooLarge`] for a page over the decode limit that the
    /// WebView cannot show as stored.
    pub fn page(&self, page: PageData, fit: Fit) -> Result<Rendered> {
        let bytes = match page {
            PageData::Encoded(bytes) => bytes,
            PageData::Decoded(image) => {
                let shape = Shape::Scalable {
                    width: image.width(),
                    height: image.height(),
                };
                // Checked first: `into_owned` below would copy a page that already fits.
                let image = if fit.holds(image.width(), image.height()) {
                    encode_png(&image, None)?
                } else {
                    let scaled = shrink_to_fit(&image, fit.width, fit.height, self.resize_method)?
                        .into_owned();
                    drop(image);
                    encode_png(&scaled, None)?
                };
                return Ok(Rendered { image, shape });
            }
        };
        let image = Image::new(bytes)?;
        let (width, height) = (image.width, image.height);
        if is_shown_by_webview(&image.data) {
            if fit.holds(width, height) {
                return Ok(Rendered {
                    image: Arc::new(image),
                    shape: Shape::Scalable { width, height },
                });
            }
            if is_animated(&image.data)? {
                return Ok(Rendered {
                    image: Arc::new(image),
                    shape: Shape::Fixed { width, height },
                });
            }
        }
        self.render(image, fit)
    }

    /// Fits a reader's preview to `PREVIEW` and encodes it as JPEG.
    ///
    /// Associated rather than a method, like [`Pipeline::thumbnail`]: a preview's size
    /// owes nothing to the book's display settings.
    ///
    /// # Arguments
    ///
    /// * `page` - The preview, as the reader's `read_preview` delivered it.
    ///
    /// # Returns
    ///
    /// A JPEG within `PREVIEW.max_size` on both sides.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the bytes are not a supported image, or the resize or the
    /// encode fails.
    pub fn preview(page: &PageData) -> Result<Arc<Image>> {
        fit_to_spec(page, &PREVIEW)
    }

    /// Shrinks a reader's cover, or a full page when the format has no cover of its own,
    /// to a bookshelf cover.
    ///
    /// Associated rather than a method: a thumbnail's size is fixed by what displays it,
    /// so unlike [`Pipeline::page`] it owes nothing to the book's display settings. It
    /// lives here because this is the only module that decodes.
    ///
    /// # Arguments
    ///
    /// * `page` - The reader's `read_cover` answer, or its `read_page` answer when there
    ///   is none.
    ///
    /// # Returns
    ///
    /// A JPEG within `COVER.max_size` on both sides.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the bytes are not a supported image, or the resize or the
    /// encode fails.
    pub fn thumbnail(page: &PageData) -> Result<Arc<Image>> {
        fit_to_spec(page, &COVER)
    }

    /// Shrinks a page, or a reader's cover of it, for the reader's page list.
    ///
    /// # Arguments
    ///
    /// * `page` - The reader's `read_cover` answer, or its `read_page` answer when there
    ///   is none.
    ///
    /// # Returns
    ///
    /// A JPEG within `PAGE_THUMBNAIL.max_size` on both sides.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the bytes are not a supported image, or the resize or the
    /// encode fails.
    pub fn page_thumbnail(page: &PageData) -> Result<Arc<Image>> {
        fit_to_spec(page, &PAGE_THUMBNAIL)
    }

    /// Shrinks a page the viewer already received for the reader's page list.
    ///
    /// # Arguments
    ///
    /// * `page` - The page, as [`Pipeline::page`] made it for any box.
    ///
    /// # Returns
    ///
    /// A JPEG within `PAGE_THUMBNAIL.max_size` on both sides.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the page cannot be decoded, or the resize or the encode fails.
    pub fn thumbnail_of(page: &Image) -> Result<Arc<Image>> {
        generate_thumbnail(&page.data, &PAGE_THUMBNAIL)
    }

    /// Writes a stored page as PNG, resized into `fit` when it is outside it.
    ///
    /// The orientation — EXIF, or an AVIF's `irot`/`imir` — is applied to the pixels
    /// first. The PNG written here carries no EXIF, so the browser has nothing to rotate
    /// a second time. The ICC profile, if there is one, is copied across so the colours
    /// are read the way the source meant, except a CMYK one: `image` has turned those pixels
    /// into RGB, which the profile does not describe.
    ///
    /// Lossless, because the page is now drawn at 1:1 and a re-encode's artifacts would
    /// be shown at full size rather than blurred away by the browser's downscale. PNG is
    /// also the cheapest of the candidates a browser reads: `image`'s JPEG encoder is
    /// scalar pure Rust and takes 27-42 ms a page against PNG's 4-10 ms, and on line art
    /// it comes out larger as well.
    ///
    /// The target is fitted from the size `image` reports, the one the inside-the-box
    /// test used, so the shape predicts it exactly even where a header disagrees with
    /// the pixels it describes.
    fn render(&self, image: Image, fit: Fit) -> Result<Rendered> {
        let (width, height) = (image.width, image.height);
        let data = &image.data[..];
        let reader = ImageReader::new(Cursor::new(data)).with_guessed_format()?;
        let format = reader.format();
        let mut decoder = reader.into_decoder()?;
        // What `ImageReader::decode` checks before allocating the pixel buffer. A page
        // too large to decode is still a page: the viewer gets it as stored, if it can show it.
        let decoded_bytes = decoder.total_bytes();
        if Limits::default().reserve(decoded_bytes).is_err() {
            if !is_shown_by_webview(data) {
                return Err(Error::PageTooLarge(format!(
                    "{width}x{height} pixels take {decoded_bytes} bytes decoded, over the decode limit"
                )));
            }
            log::warn!("A page of {decoded_bytes} decoded bytes is over the decode limit; showing it unresized");
            drop(decoder);
            return Ok(Rendered {
                image: Arc::new(image),
                shape: Shape::Fixed { width, height },
            });
        }
        let (target_width, target_height) = fitted_size(width, height, fit.width, fit.height)
            .ok_or_else(|| Error::Other("Invalid image or max dimensions".into()))?;
        let orientation = stored_orientation(&mut decoder, format, data)?;
        // Bytes 16 to 20 of a profile name the colour space it describes.
        let icc_profile = decoder
            .icc_profile()?
            .filter(|profile| profile.get(16..20) != Some(b"CMYK".as_slice()));
        let mut dyn_image = DynamicImage::from_decoder(decoder).map_err(|e| match e {
            // The TIFF decoder also limits its own buffers.
            ImageError::Limits(_) => Error::PageTooLarge(format!("{width}x{height} pixels: {e}")),
            e => e.into(),
        })?;
        dyn_image.apply_orientation(orientation);

        if (target_width, target_height) != (dyn_image.width(), dyn_image.height()) {
            // Use SIMD accelerated resizing.
            dyn_image = resize_exact(&dyn_image, target_width, target_height, self.resize_method)?;
        }
        Ok(Rendered {
            image: encode_png(&dyn_image, icc_profile)?,
            shape: Shape::Scalable { width, height },
        })
    }
}

/// Fits `page` to `spec` and encodes it as JPEG.
fn fit_to_spec(page: &PageData, spec: &ThumbnailSpec) -> Result<Arc<Image>> {
    match page {
        PageData::Encoded(bytes) => generate_thumbnail(bytes, spec),
        PageData::Decoded(image) => Ok(Arc::new(encode_thumbnail(image, spec)?)),
    }
}

/// Writes `image` as PNG, carrying `icc_profile` across when there is one.
fn encode_png(image: &DynamicImage, icc_profile: Option<Vec<u8>>) -> Result<Arc<Image>> {
    let mut buffer = Vec::new();
    let mut encoder = PngEncoder::new(&mut buffer);
    if let Some(profile) = icc_profile {
        encoder
            .set_icc_profile(profile)
            .map_err(ImageError::Unsupported)?;
    }
    image.write_with_encoder(encoder)?;

    Ok(Arc::new(Image {
        data: buffer,
        width: image.width(),
        height: image.height(),
    }))
}

#[cfg(test)]
pub(crate) mod tests {
    use image::ImageFormat;
    use rstest::rstest;

    use super::*;
    use crate::image::types::tests::{dds, encoded, TiffFixture};

    /// A box every small fixture fits.
    const ROOMY: Fit = Fit {
        width: 100,
        height: 100,
    };

    /// A 4x2 opaque PNG of four saturated columns, so a resize is visible and a lossy
    /// re-encode of the result cannot come back unchanged.
    fn opaque_png() -> Vec<u8> {
        let mut source = image::RgbImage::new(4, 2);
        let columns = [[255u8, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]];
        for (x, colour) in columns.iter().enumerate() {
            for y in 0..2 {
                source.put_pixel(x as u32, y, image::Rgb(*colour));
            }
        }

        let mut buffer = Vec::new();
        image::DynamicImage::ImageRgb8(source)
            .write_to(&mut Cursor::new(&mut buffer), ImageFormat::Png)
            .expect("failed to encode the fixture");
        buffer
    }

    /// The same size, but with an alpha channel.
    fn alpha_png() -> Vec<u8> {
        let mut buffer = Vec::new();
        image::DynamicImage::ImageRgba8(image::RgbaImage::new(4, 2))
            .write_to(&mut Cursor::new(&mut buffer), ImageFormat::Png)
            .expect("failed to encode the fixture");
        buffer
    }

    fn decode(data: &[u8]) -> image::DynamicImage {
        ImageReader::new(Cursor::new(data))
            .with_guessed_format()
            .unwrap()
            .decode()
            .unwrap()
    }

    /// A pipeline with a height cap (`0` for none).
    fn pipeline(max_image_height: u32) -> Pipeline {
        Pipeline {
            max_image_height,
            resize_method: ResizeFilter::Bilinear,
        }
    }

    /// A PNG header declaring 20000 x 20000 RGBA8 (1.6 GB decoded) with no pixel data.
    pub(crate) fn oversized_png() -> Vec<u8> {
        fn chunk(out: &mut Vec<u8>, kind: &[u8], data: &[u8]) {
            out.extend_from_slice(&(data.len() as u32).to_be_bytes());
            let body = [kind, data].concat();
            out.extend_from_slice(&body);
            out.extend_from_slice(&crc32fast::hash(&body).to_be_bytes());
        }
        let mut ihdr = Vec::new();
        ihdr.extend_from_slice(&20000u32.to_be_bytes());
        ihdr.extend_from_slice(&20000u32.to_be_bytes());
        ihdr.extend_from_slice(&[8, 6, 0, 0, 0]);
        let mut png = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
        chunk(&mut png, b"IHDR", &ihdr);
        chunk(&mut png, b"IDAT", &[]);
        chunk(&mut png, b"IEND", &[]);
        png
    }

    #[test]
    fn a_page_over_the_decode_limit_is_shown_unresized() {
        let bytes = oversized_png();

        let page = pipeline(0)
            .page(
                PageData::Encoded(bytes.clone()),
                Fit {
                    width: 800,
                    height: 600,
                },
            )
            .unwrap()
            .image;

        assert_eq!(page.width, 20000);
        assert_eq!(page.data, bytes);
    }

    #[test]
    fn an_unbounded_fit_passes_bytes_through() {
        let bytes = opaque_png();
        let pipeline = pipeline(0);
        assert_eq!(pipeline.fit(Fit::UNBOUNDED), Fit::UNBOUNDED);

        // Nothing bounds the page: the bytes reach the viewer as the archive stored them.
        let image = pipeline
            .page(
                PageData::Encoded(bytes.clone()),
                pipeline.fit(Fit::UNBOUNDED),
            )
            .unwrap()
            .image;
        assert_eq!(image.data, bytes);
        assert_eq!((image.width, image.height), (4, 2));
    }

    #[test]
    fn page_passes_bytes_through_when_already_inside_the_box() {
        let bytes = opaque_png();
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 100,
            height: 100,
        };
        let image = pipeline
            .page(PageData::Encoded(bytes.clone()), pipeline.fit(slot))
            .unwrap()
            .image;
        assert_eq!(image.data, bytes);
    }

    #[test]
    fn an_animated_page_passes_through_even_outside_the_box() {
        let bytes = crate::image::types::tests::animated_gif();
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 2,
            height: 100,
        };

        // The still fixture of the same size is shrunk by this box (see
        // `page_shrinks_to_the_display_box`); the animation is not, or it would lose
        // every frame but the first.
        let image = pipeline
            .page(PageData::Encoded(bytes.clone()), pipeline.fit(slot))
            .unwrap()
            .image;
        assert_eq!(image.data, bytes);
        assert_eq!((image.width, image.height), (4, 2));
    }

    #[test]
    fn an_avif_page_shrinks_like_any_other() {
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 2,
            height: 100,
        };
        let image = pipeline
            .page(
                PageData::Encoded(crate::image::avif::tests::avif()),
                pipeline.fit(slot),
            )
            .unwrap()
            .image;
        assert_eq!((image.width, image.height), (2, 1));
        assert_eq!(image::guess_format(&image.data).unwrap(), ImageFormat::Png);
    }

    #[test]
    fn page_shrinks_to_the_display_box() {
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 2,
            height: 100,
        };
        let image = pipeline
            .page(PageData::Encoded(opaque_png()), pipeline.fit(slot))
            .unwrap()
            .image;

        // Width-bound: the box is narrower than the page but taller, and the aspect
        // ratio is kept. Only a `Fit` that carries both axes can express this.
        assert_eq!((image.width, image.height), (2, 1));
    }

    #[test]
    fn page_shrinks_to_the_height_cap() {
        let pipeline = pipeline(1);
        let image = pipeline
            .page(
                PageData::Encoded(opaque_png()),
                pipeline.fit(Fit::UNBOUNDED),
            )
            .unwrap()
            .image;
        assert_eq!((image.width, image.height), (2, 1));
    }

    #[test]
    fn a_slot_with_a_zero_side_is_refused() {
        assert!(Fit::slot(0, 10).is_err());
        assert!(Fit::slot(10, 0).is_err());
        assert_eq!(
            Fit::slot(4, 2).unwrap(),
            Fit {
                width: 4,
                height: 2
            }
        );
    }

    #[test]
    fn the_fit_is_the_slot_with_the_height_cap() {
        let slot = Fit {
            width: 400,
            height: 300,
        };
        assert_eq!(pipeline(0).fit(slot), slot);
        assert_eq!(
            pipeline(200).fit(slot),
            Fit {
                width: 400,
                height: 200
            }
        );
    }

    #[test]
    fn the_height_cap_still_wins_inside_a_larger_box() {
        let pipeline = pipeline(1);
        let slot = Fit {
            width: 100,
            height: 100,
        };

        // The slot would hold the page whole; the setting is what the user asked for.
        assert_eq!(
            pipeline.fit(slot),
            Fit {
                width: 100,
                height: 1
            }
        );
        let image = pipeline
            .page(PageData::Encoded(opaque_png()), pipeline.fit(slot))
            .unwrap()
            .image;
        assert_eq!(image.height, 1);
    }

    #[test]
    fn the_magnified_box_is_the_slot_times_the_zoom() {
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 400,
            height: 300,
        };
        assert_eq!(pipeline.magnified_fit(slot, 1.0), pipeline.fit(slot));
        assert_eq!(
            pipeline.magnified_fit(slot, 2.0),
            Fit {
                width: 800,
                height: 600
            }
        );
        assert_eq!(
            pipeline.magnified_fit(slot, 1.5),
            Fit {
                width: 600,
                height: 450
            }
        );
        // 401 * 1.5 = 601.5 rounds to 602.
        assert_eq!(
            pipeline.magnified_fit(
                Fit {
                    width: 401,
                    height: 300
                },
                1.5
            ),
            Fit {
                width: 602,
                height: 450
            }
        );
    }

    #[test]
    fn the_magnified_box_keeps_the_height_cap_and_the_zoom_bounds() {
        let slot = Fit {
            width: 400,
            height: 300,
        };
        assert_eq!(
            pipeline(500).magnified_fit(slot, 2.0),
            Fit {
                width: 800,
                height: 500
            }
        );

        let pipeline = pipeline(0);
        assert_eq!(pipeline.magnified_fit(slot, 0.5), pipeline.fit(slot));
        assert_eq!(pipeline.magnified_fit(slot, f64::NAN), pipeline.fit(slot));
        assert_eq!(
            pipeline.magnified_fit(slot, f64::NEG_INFINITY),
            pipeline.fit(slot)
        );
        assert_eq!(
            pipeline.magnified_fit(slot, 1000.0),
            pipeline.magnified_fit(slot, 100.0)
        );
        assert_eq!(
            pipeline.magnified_fit(slot, f64::INFINITY),
            pipeline.magnified_fit(slot, 100.0)
        );
        assert_eq!(
            pipeline.magnified_fit(slot, 100.0),
            Fit {
                width: 40_000,
                height: 30_000
            }
        );
        // Saturates rather than wrapping.
        let wide = Fit {
            width: u32::MAX,
            height: 1,
        };
        assert_eq!(pipeline.magnified_fit(wide, 100.0).width, u32::MAX);
    }

    #[test]
    fn an_unbounded_slot_stays_unbounded_when_magnified() {
        assert_eq!(
            pipeline(0).magnified_fit(Fit::UNBOUNDED, 2.0),
            Fit::UNBOUNDED
        );
        assert_eq!(
            pipeline(7).magnified_fit(Fit::UNBOUNDED, 2.0),
            Fit {
                width: u32::MAX,
                height: 7
            }
        );
    }

    #[test]
    fn a_shrunk_page_is_a_lossless_png() {
        let bytes = opaque_png();
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 2,
            height: 100,
        };
        let image = pipeline
            .page(PageData::Encoded(bytes.clone()), pipeline.fit(slot))
            .unwrap()
            .image;

        assert_eq!(
            image::guess_format(&image.data).unwrap(),
            ImageFormat::Png,
            "the page is drawn at 1:1, so a re-encode's artifacts would be shown at full size"
        );

        // The bytes the viewer receives must decode back to the resize's own output,
        // pixel for pixel. This is the assertion the old JPEG encoder fails.
        let expected = shrink_to_fit(&decode(&bytes), 2, 100, ResizeFilter::Bilinear)
            .unwrap()
            .into_owned();
        assert_eq!(decode(&image.data).to_rgb8(), expected.to_rgb8());
    }

    /// A minimal big-endian EXIF block whose only entry is Orientation = 6 (rotate 90° CW).
    const EXIF_ROTATE_90: [u8; 26] = [
        0x4D, 0x4D, 0x00, 0x2A, // "MM", 42
        0x00, 0x00, 0x00, 0x08, // offset of the first IFD
        0x00, 0x01, // one entry
        0x01, 0x12, 0x00, 0x03, // tag 0x0112 Orientation, type SHORT
        0x00, 0x00, 0x00, 0x01, // count 1
        0x00, 0x06, 0x00, 0x00, // value 6, padding
        0x00, 0x00, 0x00, 0x00, // no next IFD
    ];

    /// `opaque_png` with an eXIf chunk that says the page is stored on its side.
    fn rotated_png() -> Vec<u8> {
        let mut buffer = Vec::new();
        let mut encoder = image::codecs::png::PngEncoder::new(&mut buffer);
        encoder.set_exif_metadata(EXIF_ROTATE_90.to_vec()).unwrap();
        decode(&opaque_png()).write_with_encoder(encoder).unwrap();
        buffer
    }

    #[test]
    fn shrinking_applies_the_exif_orientation() {
        // The header says 4x2, so a 1-wide box shrinks it. Upright the page is 2x4, and
        // 2x4 into 1x100 is 1x2; unrotated it would have come out 1x1.
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 1,
            height: 100,
        };
        let image = pipeline
            .page(PageData::Encoded(rotated_png()), pipeline.fit(slot))
            .unwrap()
            .image;
        assert_eq!((image.width, image.height), (1, 2));

        // Nothing is left for the browser to rotate again.
        let mut decoder =
            image::codecs::png::PngDecoder::new(Cursor::new(&image.data[..])).unwrap();
        assert_eq!(
            decoder.orientation().unwrap(),
            image::metadata::Orientation::NoTransforms
        );
    }

    #[test]
    fn shrinking_applies_the_avif_rotation() {
        // `ispe` says 8x4, so a 1-wide box shrinks it. `irot` 1 turns it upright to 4x8,
        // and 4x8 into 1x100 is 1x2; unrotated it would have come out 1x1.
        let bytes = crate::image::avif::tests::transformed_avif(&[(b"irot", &[1u8][..])]);
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 1,
            height: 100,
        };
        let image = pipeline
            .page(PageData::Encoded(bytes), pipeline.fit(slot))
            .unwrap()
            .image;
        assert_eq!((image.width, image.height), (1, 2));
    }

    /// `opaque_png` tagged with a (dummy) ICC profile. `png` stores the bytes verbatim.
    fn profiled_png() -> Vec<u8> {
        let mut buffer = Vec::new();
        let mut encoder = PngEncoder::new(&mut buffer);
        encoder
            .set_icc_profile(b"not a real profile".to_vec())
            .unwrap();
        decode(&opaque_png()).write_with_encoder(encoder).unwrap();
        buffer
    }

    #[test]
    fn shrinking_keeps_the_icc_profile() {
        let pipeline = pipeline(0);
        let slot = Fit {
            width: 2,
            height: 100,
        };
        let image = pipeline
            .page(PageData::Encoded(profiled_png()), pipeline.fit(slot))
            .unwrap()
            .image;
        assert_eq!((image.width, image.height), (2, 1));

        let mut decoder =
            image::codecs::png::PngDecoder::new(Cursor::new(&image.data[..])).unwrap();
        assert_eq!(
            decoder.icc_profile().unwrap().as_deref(),
            Some(&b"not a real profile"[..])
        );
    }

    #[test]
    fn shrinking_keeps_alpha() {
        let pipeline = pipeline(1);
        let image = pipeline
            .page(PageData::Encoded(alpha_png()), pipeline.fit(Fit::UNBOUNDED))
            .unwrap()
            .image;

        // Transparency survived the format change that made every page PNG; before it,
        // this was the one page that escaped being re-encoded as JPEG.
        assert_eq!(image::guess_format(&image.data).unwrap(), ImageFormat::Png);
        assert!(decode(&image.data).color().has_alpha());
    }

    fn large_png() -> Vec<u8> {
        let mut buffer = Vec::new();
        image::DynamicImage::new_rgb8(1200, 600)
            .write_to(&mut Cursor::new(&mut buffer), ImageFormat::Png)
            .unwrap();
        buffer
    }

    #[test]
    fn an_encoded_preview_is_fitted_to_the_preview_contract() {
        let preview = Pipeline::preview(&PageData::Encoded(large_png())).unwrap();
        assert_eq!(
            image::guess_format(&preview.data).unwrap(),
            ImageFormat::Jpeg
        );
        assert_eq!(
            (preview.width, preview.height),
            (PREVIEW.max_size, PREVIEW.max_size / 2)
        );
    }

    #[test]
    fn a_decoded_preview_is_fitted_to_the_preview_contract() {
        let page = PageData::Decoded(image::DynamicImage::new_rgb8(1200, 600));
        let preview = Pipeline::preview(&page).unwrap();
        assert_eq!(
            image::guess_format(&preview.data).unwrap(),
            ImageFormat::Jpeg
        );
        assert_eq!(
            (preview.width, preview.height),
            (PREVIEW.max_size, PREVIEW.max_size / 2)
        );
    }

    #[test]
    fn thumbnail_shrinks_to_the_thumbnail_contract() {
        let mut buffer = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(2000, 1000))
            .write_to(&mut Cursor::new(&mut buffer), ImageFormat::Png)
            .unwrap();

        let thumbnail = Pipeline::thumbnail(&PageData::Encoded(buffer)).unwrap();
        assert_eq!(thumbnail.width, COVER.max_size);
        assert!(thumbnail.height <= COVER.max_size);
    }

    fn decoded_page() -> PageData {
        PageData::Decoded(decode(&opaque_png()))
    }

    #[test]
    fn a_decoded_page_inside_the_box_is_encoded_as_png_at_its_size() {
        let image = pipeline(0)
            .page(decoded_page(), Fit::UNBOUNDED)
            .unwrap()
            .image;
        assert_eq!(image::guess_format(&image.data).unwrap(), ImageFormat::Png);
        assert_eq!((image.width, image.height), (4, 2));
        // `as_rgb8` is `None` for RGBA, so this also pins that no alpha channel was added.
        assert_eq!(
            decode(&image.data).as_rgb8(),
            decode(&opaque_png()).as_rgb8()
        );
    }

    #[test]
    fn a_decoded_page_outside_the_box_is_shrunk_and_encoded_as_png() {
        let image = pipeline(0)
            .page(
                decoded_page(),
                Fit {
                    width: 2,
                    height: 2,
                },
            )
            .unwrap()
            .image;
        assert_eq!(image::guess_format(&image.data).unwrap(), ImageFormat::Png);
        assert_eq!((image.width, image.height), (2, 1));
        let decoded = decode(&image.data);
        assert_eq!((decoded.width(), decoded.height()), (2, 1));
        assert!(decoded.as_rgb8().is_some());
    }

    #[test]
    fn a_decoded_page_shrinks_to_the_height_cap() {
        let pipeline = pipeline(1);
        let image = pipeline
            .page(decoded_page(), pipeline.fit(Fit::UNBOUNDED))
            .unwrap()
            .image;
        assert_eq!((image.width, image.height), (2, 1));
    }

    #[test]
    fn a_decoded_page_thumbnail_meets_the_cover_contract() {
        // Larger than COVER, so the spec it shrinks to is pinned.
        let page = PageData::Decoded(image::DynamicImage::new_rgb8(2000, 1000));
        let thumbnail = Pipeline::thumbnail(&page).unwrap();
        assert_eq!(
            image::guess_format(&thumbnail.data).unwrap(),
            ImageFormat::Jpeg
        );
        assert_eq!(
            (thumbnail.width, thumbnail.height),
            (COVER.max_size, COVER.max_size / 2)
        );
    }

    /// Boxes around the small fixtures: unbounded, exact and transposed for each rotated
    /// fixture, bound by width, by height, by both, and tiny.
    const BOXES: [Fit; 9] = [
        Fit::UNBOUNDED,
        Fit {
            width: 4,
            height: 2,
        },
        Fit {
            width: 2,
            height: 4,
        },
        // The rotated AVIF: stored 8x4, upright 4x8.
        Fit {
            width: 8,
            height: 4,
        },
        Fit {
            width: 4,
            height: 8,
        },
        Fit {
            width: 2,
            height: 100,
        },
        Fit {
            width: 100,
            height: 1,
        },
        Fit {
            width: 3,
            height: 3,
        },
        Fit {
            width: 1,
            height: 1,
        },
    ];

    /// Renders `page` into every box, and checks that the shape seen in each predicts the
    /// size produced in every other.
    fn assert_shape_predicts_every_box(page: impl Fn() -> PageData) {
        let pipeline = pipeline(0);
        let rendered: Vec<Rendered> = BOXES
            .iter()
            .map(|&fit| pipeline.page(page(), fit).unwrap())
            .collect();
        for (seen_in, from) in BOXES.iter().zip(&rendered) {
            for (fit, actual) in BOXES.iter().zip(&rendered) {
                assert_eq!(
                    from.shape.output_size(*fit),
                    Some((actual.image.width, actual.image.height)),
                    "shape seen in {seen_in:?}, predicted for {fit:?}"
                );
            }
        }
    }

    #[rstest]
    #[case::tiff(encoded(ImageFormat::Tiff), (4, 2))]
    #[case::pnm(encoded(ImageFormat::Pnm), (4, 2))]
    #[case::qoi(encoded(ImageFormat::Qoi), (4, 2))]
    #[case::farbfeld(encoded(ImageFormat::Farbfeld), (4, 2))]
    #[case::dds(dds(), (4, 4))]
    fn a_page_the_webview_cannot_show_becomes_a_png_inside_the_box(
        #[case] bytes: Vec<u8>,
        #[case] size: (u32, u32),
    ) {
        let rendered = pipeline(0)
            .page(PageData::Encoded(bytes.clone()), ROOMY)
            .unwrap();

        assert_eq!(
            image::guess_format(&rendered.image.data).unwrap(),
            ImageFormat::Png
        );
        assert_eq!((rendered.image.width, rendered.image.height), size);
        assert_eq!(
            rendered.shape,
            Shape::Scalable {
                width: size.0,
                height: size.1
            }
        );
        assert_eq!(decode(&rendered.image.data), decode(&bytes));
        assert_shape_predicts_every_box(|| PageData::Encoded(bytes.clone()));
    }

    #[test]
    fn a_bmp_inside_the_box_passes_through() {
        let bytes = encoded(ImageFormat::Bmp);

        let page = pipeline(0)
            .page(PageData::Encoded(bytes.clone()), ROOMY)
            .unwrap();

        assert_eq!(page.image.data, bytes);
    }

    #[test]
    fn a_turned_tiff_inside_the_box_comes_out_upright() {
        let tiff = TiffFixture {
            orientation: 6,
            ..TiffFixture::new(4, 2)
        };

        let page = pipeline(0)
            .page(PageData::Encoded(tiff.bytes()), ROOMY)
            .unwrap();

        assert_eq!((page.image.width, page.image.height), (2, 4));
        assert_eq!(decode(&page.image.data).width(), 2);
        assert_eq!(
            page.shape,
            Shape::Scalable {
                width: 2,
                height: 4
            }
        );
    }

    #[rstest]
    #[case::rgb(b"RGB ", true)]
    #[case::cmyk(b"CMYK", false)]
    fn a_profile_is_kept_unless_it_describes_cmyk(#[case] space: &[u8; 4], #[case] kept: bool) {
        let mut profile = vec![7; 128];
        profile[16..20].copy_from_slice(space);
        // The rule goes by the profile: `image` tells a CMYK TIFF, but not a CMYK JPEG.
        let tiff = TiffFixture {
            icc: Some(profile),
            // `image` allows a tag to be read in proportion to the size of the pixels.
            ..TiffFixture::new(100, 50)
        };

        let page = pipeline(0)
            .page(PageData::Encoded(tiff.bytes()), ROOMY)
            .unwrap();

        let mut png =
            image::codecs::png::PngDecoder::new(Cursor::new(&page.image.data[..])).unwrap();
        assert_eq!(png.icc_profile().unwrap().is_some(), kept);
    }

    #[test]
    fn a_tiff_over_the_decode_limit_is_too_large() {
        let tiff = TiffFixture {
            with_pixels: false,
            ..TiffFixture::new(20000, 20000)
        };

        let result = pipeline(0).page(PageData::Encoded(tiff.bytes()), ROOMY);

        assert!(matches!(result, Err(Error::PageTooLarge(_))));
    }

    #[test]
    fn a_tiff_over_a_limit_of_its_decoder_is_too_large() {
        // 432 MiB as the RGB pixels the limit is checked for, 576 MiB as the CMYK ones read.
        let tiff = TiffFixture {
            cmyk: true,
            with_pixels: false,
            ..TiffFixture::new(12000, 12000)
        };

        let result = pipeline(0).page(PageData::Encoded(tiff.bytes()), ROOMY);

        assert!(matches!(result, Err(Error::PageTooLarge(_))));
    }

    /// A 40x1 PNG, so a shrink rounds its height below one pixel.
    fn wide_png() -> Vec<u8> {
        let mut buffer = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(40, 1))
            .write_to(&mut Cursor::new(&mut buffer), ImageFormat::Png)
            .expect("failed to encode the fixture");
        buffer
    }

    #[test]
    fn the_shape_of_a_still_page_predicts_its_size_in_every_box() {
        assert_shape_predicts_every_box(|| PageData::Encoded(opaque_png()));
        assert_shape_predicts_every_box(decoded_page);
        assert_shape_predicts_every_box(|| PageData::Encoded(wide_png()));
    }

    #[test]
    fn the_shape_of_a_rotated_page_predicts_its_size_in_every_box() {
        // Each box pair holds the page only upright or only as stored: `Fit { 2, 4 }` and
        // `Fit { 4, 2 }` for the PNG (4x2 stored), `Fit { 4, 8 }` and `Fit { 8, 4 }` for
        // the AVIF (8x4 stored).
        assert_shape_predicts_every_box(|| PageData::Encoded(rotated_png()));
        assert_shape_predicts_every_box(|| {
            PageData::Encoded(crate::image::avif::tests::transformed_avif(&[(
                b"irot",
                &[1u8][..],
            )]))
        });
    }

    #[test]
    fn an_animated_page_is_fixed_once_seen_outside_the_box() {
        let bytes = crate::image::types::tests::animated_gif();
        let pipeline = pipeline(0);
        let narrow = Fit {
            width: 2,
            height: 100,
        };

        // Passed through without looking for frames: the cheap path stays cheap.
        let inside = pipeline
            .page(PageData::Encoded(bytes.clone()), Fit::UNBOUNDED)
            .unwrap();
        assert_eq!(
            inside.shape,
            Shape::Scalable {
                width: 4,
                height: 2
            }
        );
        // ...so it predicts a shrunk size this page never comes out at: a miss.
        assert_eq!(inside.shape.output_size(narrow), Some((2, 1)));

        let outside = pipeline.page(PageData::Encoded(bytes), narrow).unwrap();
        assert_eq!(
            outside.shape,
            Shape::Fixed {
                width: 4,
                height: 2
            }
        );
        assert_eq!(outside.shape.output_size(narrow), Some((4, 2)));
    }

    #[test]
    fn a_page_over_the_decode_limit_is_fixed() {
        let rendered = pipeline(0)
            .page(
                PageData::Encoded(oversized_png()),
                Fit {
                    width: 800,
                    height: 600,
                },
            )
            .unwrap();
        assert_eq!(
            rendered.shape,
            Shape::Fixed {
                width: 20000,
                height: 20000
            }
        );
        assert_eq!(
            rendered.shape.output_size(Fit {
                width: 1,
                height: 1
            }),
            Some((20000, 20000))
        );
    }

    #[test]
    fn a_zero_sized_box_has_no_predicted_size() {
        let empty = Fit {
            width: 0,
            height: 4,
        };
        assert_eq!(
            Shape::Scalable {
                width: 4,
                height: 2
            }
            .output_size(empty),
            None
        );
        assert!(pipeline(0)
            .page(PageData::Encoded(opaque_png()), empty)
            .is_err());

        // A fixed page needs no box: it comes out at its own size, as predicted.
        let oversized = pipeline(0)
            .page(PageData::Encoded(oversized_png()), empty)
            .unwrap();
        assert_eq!(
            oversized.shape,
            Shape::Fixed {
                width: 20000,
                height: 20000
            }
        );
        assert_eq!(oversized.shape.output_size(empty), Some((20000, 20000)));
    }
}
