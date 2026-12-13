import { warn } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useRef, useState } from "react";
import { createBlobUrl, fetchImageMagnifiedBlob } from "../utils/ImageUtils";
import { decodeImage, type PageRequest } from "../utils/pageLoading";
import { type SlotBox, sameBox } from "../utils/pageSlots";

const NONE: ReadonlyMap<string, HTMLImageElement> = new Map();

/** A magnified copy, and the box it was rendered for. */
interface Held {
  box: SlotBox;
  image: HTMLImageElement;
}

/**
 * Fetches and holds decoded magnified images for the pages currently on screen.
 *
 * Each page is magnified from its own box. A copy is kept while its page stays on screen
 * at that box (even across closing and reopening the loupe), and released as soon as the
 * page leaves the screen or its box changes, or the book or zoom changes.
 *
 * @param containerPath The path of the open container.
 * @param pages The loaded pages on screen, each with the box it is drawn into.
 * @param zoom The loupe's magnification factor.
 * @param isLoupeEnabled Whether the loupe is currently open.
 * @returns A map from entry name to decoded `HTMLImageElement` holding its blob URL.
 */
export function useMagnifiedPages(
  containerPath: string,
  pages: readonly PageRequest[],
  zoom: number,
  isLoupeEnabled: boolean,
): ReadonlyMap<string, HTMLImageElement> {
  const [shown, setShown] = useState<ReadonlyMap<string, HTMLImageElement>>(NONE);
  const held = useRef(new Map<string, Held>());
  const inFlight = useRef(new Map<string, SlotBox>());
  const generation = useRef(0);
  const wanted = useRef(new Map<string, SlotBox>());
  const key = `${containerPath}\n${zoom}`;
  // The pages by value: a new list of the same pages is not a change.
  const wantedKey = JSON.stringify(
    pages.map((page) => [page.entry, page.box.width, page.box.height]),
  );

  const publish = useCallback(
    () =>
      setShown(
        held.current.size === 0
          ? NONE
          : new Map([...held.current].map(([entry, { image }]) => [entry, image])),
      ),
    [],
  );
  const release = useCallback((entry: string) => {
    const copy = held.current.get(entry);
    if (copy) {
      URL.revokeObjectURL(copy.image.src);
      held.current.delete(entry);
    }
  }, []);

  // What is held was rendered for one book and zoom; anything else is wrong.
  // Declared first: on a commit that changes both, this runs before the fetch below.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the key changes.
  useEffect(() => {
    generation.current += 1;
    inFlight.current.clear();
    for (const entry of [...held.current.keys()]) release(entry);
    publish();
  }, [key]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `pages` is read through `wantedKey`, so a new list of the same pages does not re-run this.
  useEffect(() => {
    const now = new Map(
      pages
        .filter(({ box }) => box.width > 0 && box.height > 0)
        .map(({ entry, box }) => [entry, box]),
    );
    wanted.current = now;
    const gone = [...held.current]
      .filter(([entry, copy]) => !sameBox(now.get(entry), copy.box))
      .map(([entry]) => entry);
    for (const entry of gone) release(entry);
    if (gone.length > 0) publish();
  }, [wantedKey, release, publish]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the pages come from `wanted`, set above when `wantedKey` changes.
  useEffect(() => {
    if (!isLoupeEnabled) return;
    const ticket = generation.current;
    for (const [entry, box] of wanted.current) {
      if (sameBox(held.current.get(entry)?.box, box) || sameBox(inFlight.current.get(entry), box)) {
        continue;
      }
      inFlight.current.set(entry, box);
      fetchImageMagnifiedBlob(containerPath, entry, box, zoom)
        .then(async (image) => {
          const stale = () =>
            ticket !== generation.current ||
            !sameBox(wanted.current.get(entry), box) ||
            sameBox(held.current.get(entry)?.box, box);
          // Checked before decoding too: a page turned away from is not worth the decode.
          if (!image || stale()) return;
          const url = createBlobUrl(image);
          const decoded = await decodeImage(url);
          if (!decoded || stale()) {
            URL.revokeObjectURL(url);
            return;
          }
          release(entry);
          held.current.set(entry, { box, image: decoded });
          publish();
        })
        .catch((e) => warn(`Failed to load ${entry} magnified: ${String(e)}`))
        .finally(() => {
          if (ticket === generation.current && inFlight.current.get(entry) === box) {
            inFlight.current.delete(entry);
          }
        });
    }
  }, [isLoupeEnabled, key, wantedKey, containerPath, zoom, release, publish]);

  useEffect(
    () => () => {
      generation.current += 1;
      for (const { image } of held.current.values()) URL.revokeObjectURL(image.src);
      held.current.clear();
      inFlight.current.clear();
    },
    [],
  );

  return shown;
}
