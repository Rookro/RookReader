/// <reference types="vite/client" />

import type { Api } from "./bindings/api";
import type { events } from "./bindings/bindings";

/** Typed E2E bridge exposed on `window` only in `VITE_E2E=true` builds. */
export interface E2eBridge {
  readonly api: Api;
  readonly events: typeof events;
}

declare global {
  interface ImportMetaEnv {
    /** Set to "true" for E2E builds to load the `@wdio/tauri-plugin` frontend bridge. */
    readonly VITE_E2E?: string;
  }

  interface Window {
    /** Typed backend API and event emitters exposed only in `VITE_E2E=true` builds. */
    __ROOKREADER_E2E__?: E2eBridge;
  }
}
