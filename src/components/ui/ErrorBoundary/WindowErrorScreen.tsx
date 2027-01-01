import i18n from "../../../i18n/config";
import { openLogFolder } from "./openLogFolder";

/**
 * Stands in for a whole window that failed to render.
 *
 * Plain HTML in the system's colors: the theme, the store and the contexts are inside the
 * part that failed.
 */
export default function WindowErrorScreen() {
  return (
    <div
      role="alert"
      style={{
        position: "fixed",
        inset: 0,
        boxSizing: "border-box",
        padding: 16,
        overflow: "auto",
        display: "flex",
        textAlign: "center",
        colorScheme: "light dark",
        background: "Canvas",
        color: "CanvasText",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ margin: "auto" }}>
        <p>{i18n.t("error-screen.window")}</p>
        <p>{i18n.t("error-screen.details")}</p>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
          <button type="button" onClick={() => window.location.reload()}>
            {i18n.t("error-screen.reload")}
          </button>
          <button type="button" onClick={openLogFolder}>
            {i18n.t("error-screen.open-log-folder")}
          </button>
        </div>
      </div>
    </div>
  );
}
