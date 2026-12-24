import { $, browser } from "@wdio/globals";

/**
 * Reader input operations, kept here so the specs express intent.
 *
 * The embedded @wdio/tauri-service provider (2.0.0) does not drive OS-level input; it
 * synthesizes JS DOM events (`tauri-plugin-wdio-webdriver` `platform/pointer_input.rs`,
 * `platform/key_input.rs`). It has no right-click: only a `click` is synthesized, for the
 * primary button, and `contextmenu` is never emitted, so `onContextMenu` handlers never fire.
 * Left-click works through the provider, so specs call `element.click()` directly.
 */

/** Navigation keys understood by the reader's window keydown listener. */
export type NavigationKey = "ArrowLeft" | "ArrowRight";

/**
 * Right-clicks the target. In the reader this moves the page back.
 *
 * PROVIDER-WORKAROUND — emulates the browser's right-button `mousedown` and `contextmenu`
 * events: the reader counts a `contextmenu` as a right click only after a right-button press,
 * so that the Menu key does not turn the page. When the provider synthesizes right-click,
 * replace the body with:
 *   const element = $(selector);
 *   await element.waitForDisplayed();
 *   await element.click({ button: "right" });
 */
export async function rightClick(selector: string): Promise<void> {
  await $(selector).waitForDisplayed();
  await browser.execute((sel: string) => {
    const el = document.querySelector(sel);
    el?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 2, buttons: 2 }),
    );
    el?.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }),
    );
  }, selector);
}

/**
 * Presses a navigation key. The reader listens for keydown on `window`.
 *
 * Dispatches the key to `window` so that it does not depend on the focus: `browser.keys` sends
 * it to the focused element, and the app ignores navigation keys typed in a text input (see
 * input/guards.ts).
 */
export async function pressKey(key: NavigationKey): Promise<void> {
  await browser.execute((k: string) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  }, key);
}

/**
 * Opens a book through the path field of the reader's toolbar.
 *
 * Sets the path and submits the form in one step instead of typing with `setValue`: that clears
 * the field first, which also takes the focus away, and the app then puts the open book's path
 * back, so the new path would be typed after the old one.
 */
export async function openPath(bookPath: string): Promise<void> {
  await $('input[aria-label="container-path-input"]').waitForDisplayed();
  await browser.execute((value: string) => {
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="container-path-input"]',
    );
    if (!input?.form) {
      throw new Error("The path field or its form was not found");
    }
    input.value = value;
    input.form.requestSubmit();
  }, bookPath);
}
