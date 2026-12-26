import { error } from "@tauri-apps/plugin-log";
import { Component, type ErrorInfo, type ReactNode } from "react";

/** Props for the ErrorBoundary component. */
export interface ErrorBoundaryProps {
  /** Names the part in the log. */
  name: string;
  /** Renders the children anew when it changes after a failure. */
  resetKey?: string | boolean;
  /** Renders what stands in for the children after a failure; `retry` renders them anew. */
  fallback: (retry: () => void) => ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasFailed: boolean;
  resetKey?: string | boolean;
}

/**
 * Keeps an error thrown while its children render from taking down what is around them:
 * logs it, and shows the fallback in their place.
 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasFailed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasFailed: true };
  }

  static getDerivedStateFromProps(
    { resetKey }: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): ErrorBoundaryState | null {
    return resetKey === state.resetKey ? null : { hasFailed: false, resetKey };
  }

  componentDidCatch(thrown: unknown, info: ErrorInfo) {
    const details = [
      `Failed to render the ${this.props.name}: ${String(thrown)}`,
      // Only some engines repeat the message in the stack.
      thrown instanceof Error && thrown.stack,
      info.componentStack,
    ];
    error(details.filter(Boolean).join("\n"));
  }

  retry = () => {
    this.setState({ hasFailed: false });
  };

  render() {
    return this.state.hasFailed ? this.props.fallback(this.retry) : this.props.children;
  }
}
