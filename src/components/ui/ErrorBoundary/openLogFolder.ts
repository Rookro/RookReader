import { appLogDir } from "@tauri-apps/api/path";
import { error } from "@tauri-apps/plugin-log";
import { openPath } from "@tauri-apps/plugin-opener";

/** Opens the folder of the app's log files in the system's file manager; a failure is logged. */
export async function openLogFolder(): Promise<void> {
  try {
    await openPath(await appLogDir());
  } catch (e) {
    error(`Failed to open the log folder: ${String(e)}`);
  }
}
