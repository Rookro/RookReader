import { Box, type SxProps, type Theme } from "@mui/material";
import { Allotment } from "allotment";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { BookWithState } from "../../../domain/entities";
import { usePaneSizes } from "../../../hooks/usePaneSizes";
import { useViewShown } from "../../../hooks/useViewShown";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { openBook } from "../../BookReader/slice";
import { setActiveView } from "../../MainView/slice";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import type { GridScrollPosition } from "../hooks/useGridScrollMemory";
import { addCollection } from "../slice";
import { addTag } from "../tagSlice";
import BookGrid from "./BookGrid";
import CreateBookTagDialog from "./Dialog/CreateBookTagDialog";
import { CreateCollectionDialog } from "./Dialog/CreateCollectionDialog";
import MenuList from "./MenuList";

/**
 * Props for the Bookshelf component
 */
export interface BookshelfProps {
  /** Sx props for the Bookshelf component */
  sx?: SxProps<Theme>;
}

/** Bookshelf component */
export default function Bookshelf({ sx }: BookshelfProps) {
  // While the bookshelf is hidden, the grid is not mounted, so it does no work; the panes and the
  // menu stay.
  const isActive = useViewShown();
  const dispatch = useAppDispatch();
  const selectedCollectionId = useAppSelector((state) => state.collection.selectedId);
  const bookshelfSortOrder = useAppSelector((state) => state.settings.bookshelf.sortOrder);
  const [isCreateCollectionDialogOpen, setIsCreateCollectionDialogOpen] = useState(false);
  const [isBookTagDialogOpen, setIsBookTagDialogOpen] = useState(false);
  const [isPaneLayoutReady, setIsPaneLayoutReady] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // The width Allotment last laid the panes out at.
  const layoutWidth = useRef<number | null>(null);
  // Where the grid was scrolled, kept while the grid is unmounted.
  const scrollMemory = useRef<GridScrollPosition | null>(null);

  const handleOpenCreateCollectionDialog = useCallback(
    () => setIsCreateCollectionDialogOpen(true),
    [],
  );
  const handleCloseCreateCollectionDialog = useCallback(
    () => setIsCreateCollectionDialogOpen(false),
    [],
  );

  const handleOpenCreateBookTagDialog = useCallback(() => setIsBookTagDialogOpen(true), []);
  const handleCloseCreateBookTagDialog = useCallback(() => setIsBookTagDialogOpen(false), []);

  const { paneSizes, setPaneSizes } = usePaneSizes("bookshelf-left-pane-sizes");

  const handlePaneSizesChange = useCallback(
    (sizes: number[]) => {
      setPaneSizes(sizes);
      // Allotment leaves its panes without inline widths until its first layout pass completes;
      // wait until the right pane receives a positive size so BookGrid does not measure a
      // shrink-to-fit intermediate width and flash a single column.
      if (sizes.length >= 2 && sizes[1] > 0) {
        const width = rootRef.current?.getBoundingClientRect().width ?? 0;
        if (width > 0) {
          layoutWidth.current = width;
        }
        setIsPaneLayoutReady(true);
      }
    },
    [setPaneSizes],
  );

  // While hidden, Allotment keeps the panes at their old widths. If the window was resized
  // meanwhile, the grid waits for Allotment to lay them out again before measuring.
  useLayoutEffect(() => {
    if (!isActive || layoutWidth.current === null) {
      return;
    }
    const width = rootRef.current?.getBoundingClientRect().width ?? 0;
    if (width > 0 && Math.abs(width - layoutWidth.current) >= 1) {
      setIsPaneLayoutReady(false);
    }
  }, [isActive]);

  const handleBookSelected = useCallback(
    (book: BookWithState) => {
      dispatch(
        openBook({
          path: book.filePath,
          origin: {
            kind: "bookshelf",
            collectionId: selectedCollectionId,
            sortOrder: bookshelfSortOrder,
          },
        }),
      );
      dispatch(setActiveView("reader"));
    },
    [dispatch, selectedCollectionId, bookshelfSortOrder],
  );

  const handleCreateCollection = useCallback(
    (name: string, iconId: string) => {
      dispatch(addCollection({ name, iconId }));
    },
    [dispatch],
  );

  const handleCreateBookTag = useCallback(
    (name: string, colorCode: string) => {
      dispatch(addTag({ name, colorCode }));
    },
    [dispatch],
  );

  return (
    <BookshelfKeyboardProvider isActive={isActive}>
      <Box ref={rootRef} sx={{ width: "100%", height: "100%", ...sx }} data-testid="bookshelf">
        <Allotment
          defaultSizes={paneSizes}
          proportionalLayout={false}
          onChange={handlePaneSizesChange}
        >
          <Allotment.Pane preferredSize={200} minSize={200}>
            <MenuList
              onClickAddCollection={handleOpenCreateCollectionDialog}
              onClickAddBookTag={handleOpenCreateBookTagDialog}
            />
          </Allotment.Pane>
          <Allotment.Pane>
            <Box
              sx={{
                width: "100%",
                height: "100%",
                backgroundColor: (theme) => theme.palette.background.default,
              }}
            >
              {isActive && (
                <BookGrid
                  isLayoutReady={isPaneLayoutReady}
                  scrollMemory={scrollMemory}
                  onBookSelect={handleBookSelected}
                />
              )}
            </Box>
          </Allotment.Pane>
        </Allotment>
        <CreateCollectionDialog
          open={isCreateCollectionDialogOpen}
          onClose={handleCloseCreateCollectionDialog}
          onCreate={handleCreateCollection}
        />
        <CreateBookTagDialog
          open={isBookTagDialogOpen}
          onClose={handleCloseCreateBookTagDialog}
          onCreate={handleCreateBookTag}
        />
      </Box>
    </BookshelfKeyboardProvider>
  );
}
