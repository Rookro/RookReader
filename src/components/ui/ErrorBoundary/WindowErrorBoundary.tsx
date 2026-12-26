import type { ReactNode } from "react";
import ErrorBoundary from "./ErrorBoundary";
import WindowErrorScreen from "./WindowErrorScreen";

/** Props for the WindowErrorBoundary component. */
export interface WindowErrorBoundaryProps {
  /** Names the window in the log. */
  name: string;
  /** The window's whole app. */
  children: ReactNode;
}

/**
 * Catches what the boundaries inside a window's app did not. It goes inside the route:
 * React Router puts its own error page around each one.
 */
export default function WindowErrorBoundary({ name, children }: WindowErrorBoundaryProps) {
  return (
    <ErrorBoundary name={name} fallback={() => <WindowErrorScreen />}>
      {children}
    </ErrorBoundary>
  );
}
