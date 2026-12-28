import { CardMedia, type SxProps, type Theme } from "@mui/material";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useState } from "react";
import dummy_thumbnail from "../../assets/dummy_thumbnail.svg";

/** Props for {@link CoverImage}. */
export interface CoverImageProps {
  /** The cover's file path; null or empty shows the placeholder. */
  thumbnailPath: string | null;
  /** The image's alternative text. */
  alt: string;
  /** Styles for the image. */
  sx?: SxProps<Theme>;
}

/**
 * A book cover that falls back to the placeholder when it fails to load.
 *
 * The failure is remembered by URL, so a reused card or a new cover path loads at once.
 */
export default function CoverImage({ thumbnailPath, alt, sx }: CoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = thumbnailPath ? convertFileSrc(thumbnailPath) : null;
  const showsCover = src !== null && src !== failedSrc;

  return (
    <CardMedia
      component="img"
      image={showsCover ? src : dummy_thumbnail}
      alt={alt}
      // A press that moves a little stays a click instead of dragging the image.
      draggable={false}
      // An error from the placeholder says nothing about the cover.
      onError={() => showsCover && setFailedSrc(src)}
      sx={sx}
    />
  );
}
