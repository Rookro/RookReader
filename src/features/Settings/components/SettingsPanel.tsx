import { Box, Container, Paper, type SxProps, type Theme, Typography } from "@mui/material";

/**
 * Properties for the TabPanel component.
 */
interface SettingsPanelProps {
  title: string;
  /** A control shown next to the title, such as a button that acts on the whole panel. */
  action?: React.ReactNode;
  children?: React.ReactNode;
  sx?: SxProps<Theme>;
}

/**
 * Tab panel component.
 */
export default function SettingsPanel(props: SettingsPanelProps) {
  const { title, action, children, sx, ...other } = props;

  return (
    <Container
      // Leaves more room to the rows while the window is narrow.
      sx={[{ paddingX: { xs: 1, md: 3 } }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...other}
    >
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
        <Typography variant="h6" sx={{ fontWeight: "bold" }}>
          {title}
        </Typography>
        {action}
      </Box>
      <Paper elevation={3} sx={{ padding: 2 }}>
        {children}
      </Paper>
    </Container>
  );
}
