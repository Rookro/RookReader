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
    <Container sx={sx} {...other}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Typography variant="h6" gutterBottom sx={{ fontWeight: "bold" }}>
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
