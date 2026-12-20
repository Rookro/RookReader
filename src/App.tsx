import { CssBaseline, ThemeProvider } from "@mui/material";
import ErrorNotifier from "./components/ui/ErrorNotifier";
import NotificationProvider from "./components/ui/Notification/NotificationContext";
import MainView from "./features/MainView/components/MainView";
import SettingsUnreadNotifier from "./features/Settings/components/SettingsUnreadNotifier";
import { useAppTheme } from "./hooks/useAppTheme";
import { useWindowBackground } from "./hooks/useWindowBackground";

export default function App() {
  const theme = useAppTheme();
  useWindowBackground(theme.palette.background.paper);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotificationProvider>
        <ErrorNotifier />
        <SettingsUnreadNotifier />
        <MainView
          sx={{
            width: "100vw",
            height: "100vh",
            overflow: "hidden",
            bgcolor: (theme) => theme.palette.background.paper,
          }}
        />
      </NotificationProvider>
    </ThemeProvider>
  );
}
