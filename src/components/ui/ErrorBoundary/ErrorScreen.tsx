import WarningAmber from "@mui/icons-material/WarningAmber";
import { Button, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useViewShown } from "../../../hooks/useViewShown";
import { releaseMouseFocus } from "../../../utils/releaseMouseFocus";
import { openLogFolder } from "./openLogFolder";

/** Props for the ErrorScreen component. */
export interface ErrorScreenProps {
  /** States which part could not be shown. */
  message: string;
  /** Called to render the part anew. */
  onRetry: () => void;
  /** Further buttons, after "Try again". */
  children?: ReactNode;
}

/**
 * Stands in for a part of the app that failed to render, and fills its place.
 *
 * Shows nothing while its view is hidden: what hides the view is part of what failed.
 */
export default function ErrorScreen({ message, onRetry, children }: ErrorScreenProps) {
  const { t } = useTranslation();
  const isShown = useViewShown();
  if (!isShown) {
    return null;
  }

  return (
    <Stack
      role="alert"
      sx={{
        width: "100%",
        height: "100%",
        overflow: "auto",
        padding: 2,
        backgroundColor: (theme) => theme.palette.background.default,
      }}
    >
      {/* Centered by its margin, so that its top stays reachable where the space is too low. */}
      <Stack sx={{ margin: "auto", alignItems: "center", textAlign: "center", gap: 1 }}>
        <WarningAmber color="warning" sx={{ fontSize: 48 }} />
        <Typography>{message}</Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t("error-screen.details")}
        </Typography>
        <Stack direction="row" sx={{ flexWrap: "wrap", justifyContent: "center", gap: 1 }}>
          <Button size="small" variant="contained" onClick={onRetry}>
            {t("error-screen.try-again")}
          </Button>
          {children}
          <Button
            size="small"
            variant="outlined"
            onClick={(e) => {
              releaseMouseFocus(e);
              void openLogFolder();
            }}
          >
            {t("error-screen.open-log-folder")}
          </Button>
        </Stack>
      </Stack>
    </Stack>
  );
}
