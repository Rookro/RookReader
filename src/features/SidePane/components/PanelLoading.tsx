import { Box, CircularProgress } from "@mui/material";

/** What a side panel shows in place of its list until that has loaded; it fills its box. */
export default function PanelLoading() {
  return (
    <Box sx={{ height: "100%", display: "flex", justifyContent: "center", alignItems: "center" }}>
      <CircularProgress />
    </Box>
  );
}
