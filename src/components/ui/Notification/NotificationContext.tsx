import Close from "@mui/icons-material/Close";
import Alert, { type AlertColor } from "@mui/material/Alert";
import Button from "@mui/material/Button";
import { lightBlue } from "@mui/material/colors";
import IconButton from "@mui/material/IconButton";
import Snackbar, { type SnackbarCloseReason } from "@mui/material/Snackbar";
import { error } from "@tauri-apps/plugin-log";
import {
  createContext,
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

/** How long a notification stays on screen before it closes by itself. */
const AUTO_HIDE_MS = 5000;

/** Where a persistent notification starts, in pixels: below the 40 px toolbar, with a gap of 8. */
const PERSISTENT_TOP = 48;

/** A button on a notification. Pressing it closes the notification. */
export interface NotificationAction {
  label: string;
  onClick: () => void;
  /** Filled, to stand out as the main one. */
  primary?: boolean;
}

/** A notification on screen or waiting for its turn. */
interface QueuedNotification {
  /** Tells one notification from the next, so each gets its own snackbar and timer. */
  id: number;
  message: string;
  severity: AlertColor;
  actions?: NotificationAction[];
}

/**
 * How a notification is shown.
 *
 * With `persist`, it shows below the toolbar, apart from the ordinary ones, until its close button
 * or one of its `actions` is pressed: it does not close by itself, on Escape or on a click
 * elsewhere. `persist` defaults to false.
 */
export type NotificationOptions =
  | { persist?: false }
  | { persist: true; actions?: NotificationAction[] };

/**
 * Interface defining the type of the notification context.
 */
interface NotificationContextType {
  /**
   * Queues a notification. Notifications are shown one at a time at the bottom center, in the
   * order requested; a request that repeats a queued message and severity is dropped, unless the
   * queued one is already closing. An information notification or an error replaces the
   * information notifications requested before it: the one on screen closes and those waiting
   * are dropped. An information notification never closes an error, warning or success, and
   * waits behind it, the newest only. Persistent notifications are queued on their own, below
   * the toolbar, beside the ordinary ones, in the order requested; nothing else closes them.
   */
  showNotification: (message: string, severity?: AlertColor, options?: NotificationOptions) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

/**
 * Custom hook to access the notification system.
 *
 * @returns The notification context containing the `showNotification` function.
 * @throws {Error} If used outside of a {@link NotificationProvider}.
 */
export const useNotification = (): NotificationContextType => {
  const context = useContext(NotificationContext);
  if (!context) {
    error("useNotification must be used within a NotificationProvider.");
    throw new Error("useNotification must be used within a NotificationProvider.");
  }
  return context;
};

/** The ordinary notifications: the first entry is on screen, the rest wait for it to leave. */
interface OrdinaryState {
  queue: QueuedNotification[];
  /** The notification on screen that was told to close and is still leaving. */
  closingId: number | null;
  /** The notification on screen once it has been shown, so that closing it plays its exit. */
  shownId: number | null;
}

type OrdinaryAction =
  | { type: "requested"; notification: QueuedNotification }
  | { type: "shown"; id: number }
  | { type: "closeRequested" }
  | { type: "exited"; id: number };

const initialOrdinaryState: OrdinaryState = { queue: [], closingId: null, shownId: null };

function ordinaryReducer(state: OrdinaryState, action: OrdinaryAction): OrdinaryState {
  switch (action.type) {
    case "requested": {
      const { notification } = action;
      const { queue, closingId, shownId } = state;
      const repeated = queue.some(
        (n) =>
          n.id !== closingId &&
          n.message === notification.message &&
          n.severity === notification.severity,
      );
      if (repeated) {
        return state;
      }
      if (notification.severity !== "info" && notification.severity !== "error") {
        return { ...state, queue: [...queue, notification] };
      }
      const [head, ...waiting] = queue;
      const kept = waiting.filter((n) => n.severity !== "info");
      if (head?.severity !== "info" || head.id === closingId) {
        return { ...state, queue: [...(head ? [head] : []), ...kept, notification] };
      }
      // A head never shown has no exit to play: MUI's Snackbar mounted closed renders nothing
      // and never calls onExited, so it would block the queue.
      if (head.id !== shownId) {
        return { ...state, queue: [...kept, notification] };
      }
      return { ...state, queue: [head, ...kept, notification], closingId: head.id };
    }
    case "shown":
      return state.queue[0]?.id === action.id ? { ...state, shownId: action.id } : state;
    case "closeRequested": {
      const head = state.queue[0];
      return head ? { ...state, closingId: head.id } : state;
    }
    case "exited":
      return {
        queue: state.queue.filter((n) => n.id !== action.id),
        closingId: state.closingId === action.id ? null : state.closingId,
        shownId: state.shownId === action.id ? null : state.shownId,
      };
  }
}

/**
 * Props for the NotificationProvider component.
 */
interface NotificationProviderProps {
  children: ReactNode;
}

/** Props for {@link NotificationSnackbar}. */
interface NotificationSnackbarProps {
  notification: QueuedNotification;
  open: boolean;
  /** Shown below the toolbar until it is closed by hand, instead of at the bottom center. */
  persist: boolean;
  onClose: (event: SyntheticEvent | Event, reason?: SnackbarCloseReason) => void;
  onExited: () => void;
}

/** One notification on screen. */
function NotificationSnackbar({
  notification,
  open,
  persist,
  onClose,
  onExited,
}: NotificationSnackbarProps) {
  const { t } = useTranslation();
  const { actions } = notification;

  return (
    <Snackbar
      open={open}
      autoHideDuration={persist ? null : AUTO_HIDE_MS}
      // Without onClose, the Snackbar ignores Escape and clickaway.
      onClose={persist ? undefined : onClose}
      slotProps={{ transition: { onExited } }}
      anchorOrigin={{ vertical: persist ? "top" : "bottom", horizontal: "center" }}
      sx={{
        // More specific than MUI's own `top`, which differs per breakpoint.
        ...(persist && { "&.MuiSnackbar-root": { top: PERSISTENT_TOP } }),
        // Below `sm` the Snackbar spans the window by itself.
        ...(actions
          ? { width: { sm: "max-content" }, maxWidth: { sm: "95%" } }
          : { maxWidth: "50%" }),
      }}
    >
      <Alert
        onClose={onClose}
        closeText={t("common.close")}
        severity={notification.severity}
        variant="filled"
        // An `action` replaces the Alert's own close button.
        action={
          actions && (
            <>
              {actions.map(({ label, onClick, primary }) => (
                <Button
                  key={label}
                  size="small"
                  color="inherit"
                  variant={primary ? "contained" : "text"}
                  disableElevation
                  onClick={(e) => {
                    // The buttons can still be pressed while the notification leaves.
                    if (open) {
                      onClose(e);
                      onClick();
                    }
                  }}
                  sx={{
                    textTransform: "none",
                    whiteSpace: "nowrap",
                    // The same in both themes, as the notification's own color is.
                    ...(primary && {
                      bgcolor: "common.white",
                      color: lightBlue[900],
                      fontWeight: "bold",
                      "&:hover": { bgcolor: lightBlue[50] },
                    }),
                  }}
                >
                  {label}
                </Button>
              ))}
              <IconButton
                size="small"
                color="inherit"
                aria-label={t("common.close")}
                onClick={onClose}
              >
                <Close fontSize="small" />
              </IconButton>
            </>
          )
        }
        sx={{
          width: "100%",
          overflowWrap: "anywhere",
          whiteSpace: "pre-wrap",
          ...(actions && {
            alignItems: "center",
            "& .MuiAlert-action": { alignItems: "center", flexShrink: 0, gap: 1, paddingTop: 0 },
          }),
        }}
      >
        {notification.message}
      </Alert>
    </Snackbar>
  );
}

/**
 * A provider component that wraps the application (or a part of it) to enable global notifications.
 * It renders the `Snackbar` components at the root level: one ordinary notification at a time at the
 * bottom center and, beside it, one persistent notification at a time below the toolbar.
 *
 * @param props The provider props.
 * @returns The provider component with the global Snackbars.
 */
export default function NotificationProvider({ children }: NotificationProviderProps) {
  const [{ queue, closingId }, dispatch] = useReducer(ordinaryReducer, initialOrdinaryState);
  // The persistent notifications: the first entry is on screen, the rest wait for it to leave.
  const [persistentQueue, setPersistentQueue] = useState<QueuedNotification[]>([]);
  const [closingPersistentId, setClosingPersistentId] = useState<number | null>(null);
  const nextId = useRef(0);

  const current = queue[0];
  const currentPersistent = persistentQueue[0];

  const showNotification = useCallback(
    (message: string, severity: AlertColor = "info", options?: NotificationOptions) => {
      const id = nextId.current++;
      if (options?.persist) {
        const { actions } = options;
        setPersistentQueue((queued) =>
          queued.some((n) => n.message === message && n.severity === severity)
            ? queued
            : [...queued, { id, message, severity, actions }],
        );
        return;
      }
      dispatch({ type: "requested", notification: { id, message, severity } });
    },
    [],
  );

  // Once on screen, closing the notification plays its exit transition.
  const currentId = current?.id;
  useEffect(() => {
    if (currentId !== undefined) {
      dispatch({ type: "shown", id: currentId });
    }
  }, [currentId]);

  const handleClose = useCallback((_e: SyntheticEvent | Event, reason?: SnackbarCloseReason) => {
    if (reason !== "clickaway") {
      dispatch({ type: "closeRequested" });
    }
  }, []);

  // The closed notification has left the screen; the next one takes its place.
  const handleExited = useCallback(() => {
    if (currentId !== undefined) {
      dispatch({ type: "exited", id: currentId });
    }
  }, [currentId]);

  const handlePersistentClose = useCallback(() => {
    if (currentPersistent) {
      setClosingPersistentId(currentPersistent.id);
    }
  }, [currentPersistent]);

  const handlePersistentExited = useCallback(() => {
    setPersistentQueue((queued) => queued.slice(1));
  }, []);

  return (
    <NotificationContext.Provider value={{ showNotification }}>
      {children}
      {current && (
        <NotificationSnackbar
          key={current.id}
          notification={current}
          open={current.id !== closingId}
          persist={false}
          onClose={handleClose}
          onExited={handleExited}
        />
      )}
      {currentPersistent && (
        <NotificationSnackbar
          key={currentPersistent.id}
          notification={currentPersistent}
          open={currentPersistent.id !== closingPersistentId}
          persist
          onClose={handlePersistentClose}
          onExited={handlePersistentExited}
        />
      )}
    </NotificationContext.Provider>
  );
}
