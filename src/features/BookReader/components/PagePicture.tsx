import BrokenImage from "@mui/icons-material/BrokenImage";
import { Box } from "@mui/material";
import { usePageThumbnail } from "../hooks/usePageThumbnail";

/** Props for {@link PagePicture}. */
export interface PagePictureProps {
  /** The index of the page in the open book. */
  index: number;
}

/** The small image of a page of the open book; it fills the box it is put in. */
export default function PagePicture({ index }: PagePictureProps) {
  const thumbnail = usePageThumbnail(index);
  const isLoaded = thumbnail.status === "loaded";
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "100%",
        height: "100%",
        color: "text.secondary",
        ...(!isLoaded && { backgroundColor: "action.hover" }),
      }}
    >
      {isLoaded && (
        <Box
          component="img"
          src={thumbnail.url}
          alt=""
          // A press that moves a little stays a click instead of dragging the image.
          draggable={false}
          sx={{
            maxWidth: "100%",
            maxHeight: "100%",
            // The margins of a page are often as white as the pane in the light theme.
            outline: "1px solid",
            outlineColor: "divider",
          }}
        />
      )}
      {thumbnail.status === "failed" && <BrokenImage />}
    </Box>
  );
}
