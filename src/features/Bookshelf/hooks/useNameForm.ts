import { useEffect, useRef, useState } from "react";
import { isNameTaken } from "../utils/names";
import { useResetOnOpen } from "./useResetOnOpen";

/** Options for {@link useNameForm}. */
export interface NameFormOptions {
  /** Whether the dialog is open. */
  open: boolean;
  /** The name to start from at each opening; empty to create. */
  initialName: string;
  /** Every item of the kind, for the check. */
  items: readonly { id: number; name: string }[];
  /** The item being edited, which may keep its name. */
  editedId?: number;
  /** Saves the trimmed name; resolves to whether it was saved. */
  onSave: (name: string) => Promise<boolean>;
  /** Closes the dialog; called once the name is saved. */
  onClose: () => void;
}

/** What {@link useNameForm} returns. */
export interface NameForm {
  /** The name as typed. */
  name: string;
  /** Changes the typed name. */
  setName: (name: string) => void;
  /** Whether to show the name as used. */
  isTaken: boolean;
  /** Whether the name can be saved: neither blank nor used. */
  canSave: boolean;
  /** Saves the name and closes the dialog; keeps it open when saving fails. */
  save: () => Promise<void>;
}

/**
 * The name of a dialog that creates or edits a collection, a tag or a series: refuses a name
 * that another item has, and saves once.
 *
 * @param options - See {@link NameFormOptions}.
 * @returns The state of the name field and the save action.
 */
export function useNameForm({
  open,
  initialName,
  items,
  editedId,
  onSave,
  onClose,
}: NameFormOptions): NameForm {
  const [name, setName] = useState(initialName);
  // Holds from the start of a save on, unless it fails: the saved name joins `items` before the
  // dialog is gone, and must not be shown as used.
  const [isSubmitted, setIsSubmitted] = useState(false);
  const isSavingRef = useRef(false);
  const sessionRef = useRef(0);

  useResetOnOpen(open, () => {
    setName(initialName);
    setIsSubmitted(false);
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: a save belongs to the opening it started in.
  useEffect(() => {
    sessionRef.current += 1;
    isSavingRef.current = false;
  }, [open]);

  const isTaken = !isSubmitted && isNameTaken(name, items, editedId);
  const canSave = name.trim() !== "" && !isTaken;

  const save = async () => {
    // The dialog can still be pressed while it fades out.
    if (!open || !canSave || isSavingRef.current) return;
    const session = sessionRef.current;
    isSavingRef.current = true;
    setIsSubmitted(true);
    const isSaved = await onSave(name.trim());
    if (sessionRef.current !== session) return;
    if (isSaved) {
      // `isSavingRef` holds until the next opening: another press can arrive before the close renders.
      onClose();
    } else {
      isSavingRef.current = false;
      setIsSubmitted(false);
    }
  };

  return { name, setName, isTaken, canSave, save };
}
