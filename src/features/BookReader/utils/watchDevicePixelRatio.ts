/**
 * Returns the window's current device pixel ratio, falling back to `1` when the browser
 * reports `0` or an unset value.
 *
 * @returns A positive device pixel ratio.
 */
export const currentDevicePixelRatio = (): number => window.devicePixelRatio || 1;

/**
 * Watches for changes to `window.devicePixelRatio` (for example moving a window across
 * displays with different scale factors, or changing browser zoom).
 *
 * A `(resolution: Xdppx)` media query only fires once when the ratio leaves `X`, so each
 * change detaches the previous listener and subscribes again at the new ratio.
 *
 * @param onChange Called whenever the device pixel ratio changes.
 * @returns Cleanup function that detaches the active listener and stops re-subscribing.
 */
export function watchDevicePixelRatio(onChange: () => void): () => void {
  let stopped = false;
  let current: MediaQueryList | null = null;
  let currentListener: (() => void) | null = null;

  const detach = () => {
    if (current && currentListener) {
      current.removeEventListener("change", currentListener);
    }
    current = null;
    currentListener = null;
  };

  const subscribe = () => {
    const media = window.matchMedia(`(resolution: ${currentDevicePixelRatio()}dppx)`);
    const listener = () => {
      if (stopped || media !== current) {
        return;
      }
      detach();
      subscribe();
      onChange();
    };
    current = media;
    currentListener = listener;
    media.addEventListener("change", listener);
  };

  subscribe();

  return () => {
    stopped = true;
    detach();
  };
}
