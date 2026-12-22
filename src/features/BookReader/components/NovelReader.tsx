import { Badge, Box, CircularProgress } from "@mui/material";
import { useNovelReader } from "../hooks/useNovelReader";
import ReaderErrorOverlay from "./ReaderErrorOverlay";

/** Props for the NovelReader component */
export interface NovelReaderProps {
  /** Path to the local EPUB file */
  filePath: string;
}

/**
 * Component for rendering Novel EPUB files.
 *
 * @beta
 *
 * @remarks
 * This component is currently in beta and may be subject to breaking changes
 * in future releases.
 */
export default function NovelReader({ filePath }: NovelReaderProps) {
  const {
    viewerRef,
    handleViewerClick,
    handleViewerContextMenu,
    handleViewerWheel,
    loadError,
    isLoading,
  } = useNovelReader({ filePath });

  return (
    <Badge
      badgeContent="Beta"
      color="primary"
      anchorOrigin={{
        vertical: "bottom",
        horizontal: "right",
      }}
      sx={{
        width: "100%",
        height: "100%",
        "& .MuiBadge-badge": {
          bottom: 12,
          right: 20,
        },
      }}
    >
      <Box
        component="div"
        ref={viewerRef}
        data-testid="novel-viewer"
        onClick={handleViewerClick}
        onContextMenu={handleViewerContextMenu}
        onWheel={handleViewerWheel}
        sx={{ width: "100%", height: "100%" }}
      />
      {isLoading && !loadError ? (
        // Shown at once: it takes over from the reader's own spinner as this one mounts.
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 1,
          }}
        >
          <CircularProgress />
        </Box>
      ) : null}
      {loadError ? <ReaderErrorOverlay context="load-novel" code={loadError.code} /> : null}
    </Badge>
  );
}
