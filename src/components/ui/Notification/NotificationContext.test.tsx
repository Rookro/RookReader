import type { AlertColor } from "@mui/material";
import { act, fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, testI18n } from "../../../test/utils";
import NotificationProvider, { useNotification } from "./NotificationContext";

// Helper component to test useNotification
const TestComponent = ({ message, severity }: { message: string; severity?: AlertColor }) => {
  const { showNotification } = useNotification();
  return (
    <button type="button" onClick={() => showNotification(message, severity)}>
      Show Notification
    </button>
  );
};

// Two buttons, each queueing its own notification.
const TwoNotifications = () => {
  const { showNotification } = useNotification();
  return (
    <>
      <button type="button" onClick={() => showNotification("First")}>
        first
      </button>
      <button type="button" onClick={() => showNotification("Second", "warning")}>
        second
      </button>
    </>
  );
};

// One button queueing an information notification and an error together.
const InfoThenError = () => {
  const { showNotification } = useNotification();
  return (
    <button
      type="button"
      onClick={() => {
        showNotification("Info");
        showNotification("Error", "error");
      }}
    >
      both
    </button>
  );
};

const PersistentNotification = () => {
  const { showNotification } = useNotification();
  return (
    <button type="button" onClick={() => showNotification("Stay", "warning", { persist: true })}>
      show
    </button>
  );
};

// A button showing one notification, persistent if asked.
const ShowButton = ({
  label,
  message,
  severity,
  persist = false,
}: {
  label: string;
  message: string;
  severity?: AlertColor;
  persist?: boolean;
}) => {
  const { showNotification } = useNotification();
  return (
    <button type="button" onClick={() => showNotification(message, severity, { persist })}>
      {label}
    </button>
  );
};

// A button showing a persistent notification with two buttons of its own.
const ShowWithActions = ({
  onDetails = () => {},
  onUpdate = () => {},
}: {
  onDetails?: () => void;
  onUpdate?: () => void;
}) => {
  const { showNotification } = useNotification();
  return (
    <button
      type="button"
      onClick={() =>
        showNotification("Update", "info", {
          persist: true,
          actions: [
            { label: "Details", onClick: onDetails },
            { label: "Update Now", onClick: onUpdate, primary: true },
          ],
        })
      }
    >
      show
    </button>
  );
};

// One button requesting every message in the same click.
const Burst = ({ messages }: { messages: string[] }) => {
  const { showNotification } = useNotification();
  return (
    <button
      type="button"
      onClick={() => {
        for (const message of messages) {
          showNotification(message);
        }
      }}
    >
      burst
    </button>
  );
};

describe("NotificationContext", () => {
  const user = userEvent.setup();

  it("should render children", () => {
    renderWithProviders(
      <NotificationProvider>
        <div data-testid="child">Test Child</div>
      </NotificationProvider>,
    );
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("should throw error when useNotification is used outside NotificationProvider", () => {
    // Suppress console.error for this test as it's expected
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => {
      renderHook(() => useNotification());
    }).toThrow("useNotification must be used within a NotificationProvider.");

    consoleSpy.mockRestore();
  });

  it("should show notification when showNotification is called", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TestComponent message="Hello World" severity="success" />
      </NotificationProvider>,
    );

    const button = screen.getByRole("button");
    await user.click(button);

    // Verify notification message
    expect(screen.getByText("Hello World")).toBeInTheDocument();

    // Verify Alert variant and severity classes
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("MuiAlert-filled", "MuiAlert-colorSuccess");
  });

  it("should close notification when close button is clicked", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TestComponent message="Close Me" />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button"));
    expect(screen.getByText("Close Me")).toBeInTheDocument();

    // Find and click the close button inside the Alert
    const closeButton = screen.getByLabelText(/close/i);
    await user.click(closeButton);

    // Snackbar close usually has a transition, but the 'open' prop should change
    // In JSDOM/Testing Library, we check if it's eventually removed or hidden
    // Note: Snackbar might stay in DOM but with hidden visibility or exit transition.
    // The message is the easiest to track.

    // For MUI Snackbar, we can check if the element has been removed or is no longer visible
    // Depending on transition setup, it might take a moment.
    await waitFor(() => {
      expect(screen.queryByText("Close Me")).not.toBeInTheDocument();
    });
  });

  it("names the close button in the app's language, also after it changes", async () => {
    renderWithProviders(
      <NotificationProvider>
        <PersistentNotification />
      </NotificationProvider>,
    );
    await user.click(screen.getByRole("button", { name: "show" }));
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();

    await act(() => testI18n.changeLanguage("ja-JP"));
    try {
      expect(screen.getByRole("button", { name: "閉じる" })).toBeInTheDocument();
    } finally {
      await act(() => testI18n.changeLanguage("en-US"));
    }
  });

  it("shows a later notification after the one on screen is closed", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TwoNotifications />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "first" }));
    await user.click(screen.getByRole("button", { name: "second" }));
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.queryByText("Second")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(/close/i));

    expect(await screen.findByText("Second")).toBeInTheDocument();
    expect(screen.queryByText("First")).not.toBeInTheDocument();
  });

  it("shows a later notification after the one on screen times out", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <TwoNotifications />
        </NotificationProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "first" }));
      fireEvent.click(screen.getByRole("button", { name: "second" }));
      expect(screen.getByText("First")).toBeInTheDocument();

      // The auto-hide delay, then the exit transition.
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByText("First")).not.toBeInTheDocument();
      expect(screen.getByText("Second")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a persistent notification until it is closed", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <PersistentNotification />
        </NotificationProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "show" }));
      // Well past the auto-hide delay, then the exit transition.
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.getByText("Stay")).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText(/close/i));
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByText("Stay")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes a notification on Escape", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TestComponent message="Escape Me" />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button"));
    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByText("Escape Me")).not.toBeInTheDocument();
    });
  });

  it("does not close a persistent notification on Escape", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <PersistentNotification />
        </NotificationProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "show" }));
      fireEvent.keyDown(document, { key: "Escape" });
      // Past the exit transition it would start.
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.getByText("Stay")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not queue a notification that is already on screen", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TwoNotifications />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "first" }));
    await user.click(screen.getByRole("button", { name: "first" }));
    await user.click(screen.getByLabelText(/close/i));

    await waitFor(() => {
      expect(screen.queryByText("First")).not.toBeInTheDocument();
    });
  });

  it("does not queue a notification that is already waiting", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TwoNotifications />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "first" }));
    await user.click(screen.getByRole("button", { name: "second" }));
    await user.click(screen.getByRole("button", { name: "second" }));
    await user.click(screen.getByLabelText(/close/i));
    expect(await screen.findByText("Second")).toBeInTheDocument();

    await user.click(screen.getByLabelText(/close/i));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("queues the same message with another severity", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TestComponent message="Same" severity="info" />
        <TestComponent message="Same" severity="warning" />
      </NotificationProvider>,
    );

    const [showInfo, showWarning] = screen.getAllByRole("button");
    await user.click(showInfo);
    await user.click(showWarning);
    expect(screen.getByRole("alert")).toHaveClass("MuiAlert-colorInfo");

    await user.click(screen.getByLabelText(/close/i));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveClass("MuiAlert-colorWarning");
    });
    expect(screen.getByText("Same")).toBeInTheDocument();
  });

  it("closes an information notification on screen when an error is requested", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <TestComponent message="Info" />
          <TestComponent message="Error" severity="error" />
        </NotificationProvider>,
      );

      const [showInfo, showError] = screen.getAllByRole("button");
      fireEvent.click(showInfo);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      fireEvent.click(showError);
      // Well short of the auto-hide delay: only the exit transition.
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByText("Info")).not.toBeInTheDocument();
      expect(screen.getByText("Error")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the information notifications waiting when an error is requested", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <TestComponent message="On screen" />
          <TestComponent message="Waiting" />
          <TestComponent message="Error" severity="error" />
        </NotificationProvider>,
      );

      const [showOnScreen, showWaiting, showError] = screen.getAllByRole("button");
      fireEvent.click(showOnScreen);
      fireEvent.click(showWaiting);
      fireEvent.click(showError);
      // In small steps, so that the waiting one is caught even if it is shown only briefly.
      for (let elapsed = 0; elapsed < 1000; elapsed += 50) {
        act(() => {
          vi.advanceTimersByTime(50);
        });
        expect(screen.queryByText("Waiting")).not.toBeInTheDocument();
      }
      expect(screen.queryByText("On screen")).not.toBeInTheDocument();
      expect(screen.getByText("Error")).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText(/close/i));
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops an information notification waiting behind a warning when an error is requested", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <TestComponent message="Warning" severity="warning" />
          <TestComponent message="Waiting" />
          <TestComponent message="Error" severity="error" />
        </NotificationProvider>,
      );

      const [showWarning, showWaiting, showError] = screen.getAllByRole("button");
      fireEvent.click(showWarning);
      fireEvent.click(showWaiting);
      fireEvent.click(showError);
      act(() => {
        vi.advanceTimersByTime(4900);
      });
      expect(screen.getByText("Warning")).toBeInTheDocument();

      // In small steps through the warning's exit, to catch even a brief showing.
      for (let elapsed = 0; elapsed < 1100; elapsed += 50) {
        act(() => {
          vi.advanceTimersByTime(50);
        });
        expect(screen.queryByText("Waiting")).not.toBeInTheDocument();
      }
      expect(screen.getByText("Error")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows an error requested together with an information notification", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <InfoThenError />
        </NotificationProvider>,
      );

      fireEvent.click(screen.getByRole("button"));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByText("Info")).not.toBeInTheDocument();
      expect(screen.getByText("Error")).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText(/close/i));
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows an information notification requested after an error", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TestComponent message="Error" severity="error" />
        <TestComponent message="Info" />
      </NotificationProvider>,
    );

    const [showError, showInfo] = screen.getAllByRole("button");
    await user.click(showError);
    await user.click(showInfo);
    expect(screen.getByText("Error")).toBeInTheDocument();

    await user.click(screen.getByLabelText(/close/i));

    expect(await screen.findByText("Info")).toBeInTheDocument();
  });

  it("keeps the information notifications waiting when an error is repeated", async () => {
    renderWithProviders(
      <NotificationProvider>
        <TestComponent message="Error" severity="error" />
        <TestComponent message="Info" />
      </NotificationProvider>,
    );

    const [showError, showInfo] = screen.getAllByRole("button");
    await user.click(showError);
    await user.click(showInfo);
    await user.click(showError);

    await user.click(screen.getByLabelText(/close/i));

    expect(await screen.findByText("Info")).toBeInTheDocument();
  });

  it("does not close a warning on screen when an error is requested", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <TestComponent message="Warning" severity="warning" />
          <TestComponent message="Error" severity="error" />
        </NotificationProvider>,
      );

      const [showWarning, showError] = screen.getAllByRole("button");
      fireEvent.click(showWarning);
      fireEvent.click(showError);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText("Warning")).toBeInTheDocument();
      expect(screen.queryByText("Error")).not.toBeInTheDocument();

      // The rest of the auto-hide delay, then the exit transition.
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByText("Warning")).not.toBeInTheDocument();
      expect(screen.getByText("Error")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a persistent notification and an ordinary one at the same time", async () => {
    renderWithProviders(
      <NotificationProvider>
        <ShowButton label="ordinary" message="Hello" />
        <ShowButton label="persistent" message="Stay" severity="warning" persist />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "ordinary" }));
    await user.click(screen.getByRole("button", { name: "persistent" }));

    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.getByText("Stay")).toBeInTheDocument();
  });

  it("shows an error requested while a persistent warning is on screen at once", async () => {
    renderWithProviders(
      <NotificationProvider>
        <ShowButton label="persistent" message="Stay" severity="warning" persist />
        <ShowButton label="error" message="Error" severity="error" />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "persistent" }));
    await user.click(screen.getByRole("button", { name: "error" }));

    expect(screen.getByText("Error")).toBeInTheDocument();
    expect(screen.getByText("Stay")).toBeInTheDocument();
  });

  it("shows a persistent notification at the top center and an ordinary one at the bottom", async () => {
    renderWithProviders(
      <NotificationProvider>
        <ShowButton label="ordinary" message="Hello" />
        <ShowButton label="persistent" message="Stay" severity="warning" persist />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "ordinary" }));
    await user.click(screen.getByRole("button", { name: "persistent" }));

    expect(screen.getByText("Stay").closest(".MuiSnackbar-root")).toHaveClass(
      "MuiSnackbar-anchorOriginTopCenter",
    );
    expect(screen.getByText("Hello").closest(".MuiSnackbar-root")).toHaveClass(
      "MuiSnackbar-anchorOriginBottomCenter",
    );
  });

  it("closes the ordinary notification on Escape but not the persistent one", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="ordinary" message="Hello" />
          <ShowButton label="persistent" message="Stay" severity="warning" persist />
        </NotificationProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "persistent" }));
      fireEvent.click(screen.getByRole("button", { name: "ordinary" }));
      fireEvent.keyDown(document, { key: "Escape" });
      // Past the exit transition, well short of the auto-hide delay.
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.queryByText("Hello")).not.toBeInTheDocument();
      expect(screen.getByText("Stay")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the next persistent notification after the one on screen is closed", async () => {
    renderWithProviders(
      <NotificationProvider>
        <ShowButton label="first" message="First" severity="warning" persist />
        <ShowButton label="second" message="Second" severity="warning" persist />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "first" }));
    await user.click(screen.getByRole("button", { name: "second" }));
    // A repeat of the one on screen and of the one waiting.
    await user.click(screen.getByRole("button", { name: "first" }));
    await user.click(screen.getByRole("button", { name: "second" }));
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.queryByText("Second")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(/close/i));

    expect(await screen.findByText("Second")).toBeInTheDocument();
    expect(screen.queryByText("First")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(/close/i));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("keeps persistent information notifications when an error is requested", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="on screen" message="On screen" persist />
          <ShowButton label="waiting" message="Waiting" persist />
          <ShowButton label="error" message="Error" severity="error" />
        </NotificationProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "on screen" }));
      fireEvent.click(screen.getByRole("button", { name: "waiting" }));
      fireEvent.click(screen.getByRole("button", { name: "error" }));
      // Past the exit transition, well short of the auto-hide delay.
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText("On screen")).toBeInTheDocument();
      expect(screen.getByText("Error")).toBeInTheDocument();

      const onScreen = screen.getByText("On screen").closest(".MuiAlert-root") as HTMLElement;
      fireEvent.click(within(onScreen).getByLabelText(/close/i));
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.getByText("Waiting")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a persistent notification below the toolbar", async () => {
    renderWithProviders(
      <NotificationProvider>
        <ShowButton label="ordinary" message="Hello" />
        <ShowButton label="persistent" message="Stay" severity="warning" persist />
      </NotificationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "ordinary" }));
    await user.click(screen.getByRole("button", { name: "persistent" }));

    expect(screen.getByText("Stay").closest(".MuiSnackbar-root")).toHaveStyle({ top: "48px" });
    expect(screen.getByText("Hello").closest(".MuiSnackbar-root")).not.toHaveStyle({ top: "48px" });
  });

  describe("a notification with buttons", () => {
    it("shows the buttons and a close button in the app's language", async () => {
      renderWithProviders(
        <NotificationProvider>
          <ShowWithActions />
        </NotificationProvider>,
      );
      await user.click(screen.getByRole("button", { name: "show" }));

      expect(screen.getByRole("button", { name: "Details" })).toHaveClass("MuiButton-text");
      expect(screen.getByRole("button", { name: "Update Now" })).toHaveClass("MuiButton-contained");
      expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();

      await act(() => testI18n.changeLanguage("ja-JP"));
      try {
        expect(screen.getByRole("button", { name: "閉じる" })).toBeInTheDocument();
      } finally {
        await act(() => testI18n.changeLanguage("en-US"));
      }
    });

    it("closes and runs the action when a button is pressed", async () => {
      const onDetails = vi.fn();
      const onUpdate = vi.fn();
      renderWithProviders(
        <NotificationProvider>
          <ShowWithActions onDetails={onDetails} onUpdate={onUpdate} />
        </NotificationProvider>,
      );
      await user.click(screen.getByRole("button", { name: "show" }));

      await user.click(screen.getByRole("button", { name: "Update Now" }));

      expect(onUpdate).toHaveBeenCalledTimes(1);
      expect(onDetails).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.queryByText("Update")).not.toBeInTheDocument();
      });
    });

    it("runs an action once when the buttons are pressed again while it leaves", async () => {
      const onDetails = vi.fn();
      const onUpdate = vi.fn();
      renderWithProviders(
        <NotificationProvider>
          <ShowWithActions onDetails={onDetails} onUpdate={onUpdate} />
        </NotificationProvider>,
      );
      await user.click(screen.getByRole("button", { name: "show" }));

      const update = screen.getByRole("button", { name: "Update Now" });
      const details = screen.getByRole("button", { name: "Details" });
      fireEvent.click(update);
      fireEvent.click(update);
      fireEvent.click(details);

      expect(onUpdate).toHaveBeenCalledTimes(1);
      expect(onDetails).not.toHaveBeenCalled();
    });

    it("closes without running an action when the close button is pressed", async () => {
      const onDetails = vi.fn();
      const onUpdate = vi.fn();
      renderWithProviders(
        <NotificationProvider>
          <ShowWithActions onDetails={onDetails} onUpdate={onUpdate} />
        </NotificationProvider>,
      );
      await user.click(screen.getByRole("button", { name: "show" }));

      await user.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => {
        expect(screen.queryByText("Update")).not.toBeInTheDocument();
      });
      expect(onDetails).not.toHaveBeenCalled();
      expect(onUpdate).not.toHaveBeenCalled();
    });

    it("comes after the persistent notification before it, with working buttons", async () => {
      const onUpdate = vi.fn();
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="warn" message="Stay" severity="warning" persist />
          <ShowWithActions onUpdate={onUpdate} />
        </NotificationProvider>,
      );
      await user.click(screen.getByRole("button", { name: "warn" }));
      await user.click(screen.getByRole("button", { name: "show" }));
      expect(screen.getByText("Stay")).toBeInTheDocument();
      expect(screen.queryByText("Update")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Close" }));
      await user.click(await screen.findByRole("button", { name: "Update Now" }));

      expect(onUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe("the newest information notification", () => {
    // A notification that times out inside one step only starts its exit after the step, so
    // a check that it has gone takes a second step.
    const advance = (ms: number) => {
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    };
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("replaces an information notification on screen with the newest one", () => {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="a" message="A" />
          <ShowButton label="b" message="B" />
          <ShowButton label="c" message="C" />
        </NotificationProvider>,
      );

      click("a");
      advance(1000);
      click("b");
      click("c");
      advance(1000);

      expect(screen.queryByText("A")).not.toBeInTheDocument();
      expect(screen.queryByText("B")).not.toBeInTheDocument();
      expect(screen.getByText("C")).toBeInTheDocument();

      // C has its own full auto-hide delay.
      advance(4000);
      expect(screen.getByText("C")).toBeInTheDocument();
      advance(2000);
      advance(1000);
      expect(screen.queryByText("C")).not.toBeInTheDocument();
    });

    it("keeps working after two notifications requested in the same tick", () => {
      renderWithProviders(
        <NotificationProvider>
          <Burst messages={["A", "B"]} />
          <ShowButton label="error" message="Error" severity="error" />
        </NotificationProvider>,
      );

      click("burst");
      advance(1000);

      expect(screen.getByText("B")).toBeInTheDocument();
      expect(screen.queryByText("A")).not.toBeInTheDocument();

      advance(6000);
      advance(1000);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      click("error");
      advance(1000);
      expect(screen.getByText("Error")).toBeInTheDocument();
    });

    it("shows a repeat requested together with another information notification", () => {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="a" message="A" />
          <Burst messages={["B", "A"]} />
        </NotificationProvider>,
      );

      click("a");
      advance(1000);
      click("burst");
      advance(1000);

      expect(screen.getByText("A")).toBeInTheDocument();
      expect(screen.queryByText("B")).not.toBeInTheDocument();

      // 6 s after the first A: the A on screen is the new one, as the first would have
      // closed at 5 s and let B in. In two steps, so that the first A's close has time to run.
      advance(3000);
      advance(1000);
      expect(screen.getByText("A")).toBeInTheDocument();
      expect(screen.queryByText("B")).not.toBeInTheDocument();
    });

    it("shows the same information again when requested while it closes", () => {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="a" message="A" />
        </NotificationProvider>,
      );

      click("a");
      advance(1000);
      fireEvent.keyDown(document.body, { key: "Escape" });
      click("a");
      click("a");
      advance(1000);

      expect(screen.getAllByText("A")).toHaveLength(1);

      // The second request while it closed did not queue another A.
      advance(6000);
      advance(1000);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("keeps only the newest information waiting behind an error", () => {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="error" message="Error" severity="error" />
          <ShowButton label="a" message="A" />
          <ShowButton label="b" message="B" />
        </NotificationProvider>,
      );

      click("error");
      click("a");
      click("b");
      advance(1000);
      expect(screen.getByText("Error")).toBeInTheDocument();

      advance(5000);
      advance(1000);

      expect(screen.getByText("B")).toBeInTheDocument();
      expect(screen.queryByText("A")).not.toBeInTheDocument();
    });

    it("shows a waiting warning before a newer information notification", () => {
      renderWithProviders(
        <NotificationProvider>
          <ShowButton label="a" message="A" />
          <ShowButton label="w" message="W" severity="warning" />
          <ShowButton label="b" message="B" />
        </NotificationProvider>,
      );

      click("a");
      advance(1000);
      click("w");
      click("b");
      advance(1000);

      expect(screen.getByText("W")).toBeInTheDocument();
      expect(screen.queryByText("A")).not.toBeInTheDocument();
      expect(screen.queryByText("B")).not.toBeInTheDocument();

      advance(5000);
      advance(1000);

      expect(screen.getByText("B")).toBeInTheDocument();
    });
  });
});
