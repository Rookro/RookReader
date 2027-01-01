import type React from "react";
import { errorReported } from "../../../store/errorNotificationSlice";
import { useAppDispatch } from "../../../store/store";
import { ErrorCode } from "../../../types/Error";
import type { ErrorContext } from "../../../types/ErrorContext";
import { toFullPath } from "../../../utils/PathUtils";

/** Options for {@link usePathBox}. */
export interface PathBoxOptions {
  /** The path the box shows while it is not edited. */
  currentPath: string;
  /** What a refused path failed to do; picks the message's headline. */
  errorContext: ErrorContext;
  /** Goes to another path, already tidied. */
  onPath: (path: string) => void;
  /** Called with the box's input for Enter on the current path. */
  onCurrentPath?: (input: HTMLInputElement) => void;
}

/**
 * Submits an uncontrolled path box on Enter and when it is left, for full paths only.
 *
 * The current path is never checked, so a book stored under a relative path keeps working.
 *
 * @param options - The box's path and what to do with a submitted one.
 * @returns `handleSubmit` for the form, whose field is named `path`, and `handleBlur` for the
 * input.
 */
export function usePathBox({ currentPath, errorContext, onPath, onCurrentPath }: PathBoxOptions) {
  const dispatch = useAppDispatch();

  const submit = async (input: HTMLInputElement, isLeaving: boolean) => {
    const typed = input.value;
    const path =
      typed === currentPath || typed.trim() === "" ? currentPath : await toFullPath(typed);
    if (path === null) {
      dispatch(errorReported({ context: errorContext, code: ErrorCode.path }));
      if (isLeaving && input.value === typed) {
        input.value = currentPath;
      }
      return;
    }
    if (path !== currentPath) {
      onPath(path);
      return;
    }
    input.value = currentPath;
    if (!isLeaving && typed.trim() !== "") {
      onCurrentPath?.(input);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    // Not a form action: React resets the field after one, which would drop a refused path.
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("path");
    if (input instanceof HTMLInputElement) {
      void submit(input, false);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.currentTarget instanceof HTMLInputElement) {
      void submit(e.currentTarget, true);
    }
  };

  return { handleSubmit, handleBlur };
}
