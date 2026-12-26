import { NumberField as BaseNumberField } from "@base-ui/react/number-field";
import AddIcon from "@mui/icons-material/Add";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import RemoveIcon from "@mui/icons-material/Remove";
import { FormHelperText, type SxProps, type Theme } from "@mui/material";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormLabel from "@mui/material/FormLabel";
import OutlinedInput from "@mui/material/OutlinedInput";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { registerPendingEdit } from "../../features/Settings/pendingEdits";

interface NumberSpinnerInputProps {
  inputProps: React.ComponentPropsWithRef<"input">;
  inputValue: string;
  min?: number;
  dirtyRef: React.RefObject<boolean>;
}

function NumberSpinnerInput({ inputProps, inputValue, min, dirtyRef }: NumberSpinnerInputProps) {
  const sawInputChangeRef = React.useRef(false);
  const prevInputValueRef = React.useRef(inputValue);

  React.useEffect(() => {
    if (prevInputValueRef.current !== inputValue && sawInputChangeRef.current) {
      dirtyRef.current = true;
    }
    prevInputValueRef.current = inputValue;
    sawInputChangeRef.current = false;
  }, [inputValue, dirtyRef]);

  const { onBlur, onChange, ...restProps } = inputProps;
  return (
    <OutlinedInput
      inputRef={inputProps.ref}
      value={inputValue}
      onKeyUp={inputProps.onKeyUp}
      onKeyDown={inputProps.onKeyDown}
      onFocus={inputProps.onFocus}
      slotProps={{
        input: {
          ...restProps,
          onBlur: (e) => {
            dirtyRef.current = false;
            sawInputChangeRef.current = false;
            onBlur?.(e);
          },
          onChange: (e) => {
            sawInputChangeRef.current = true;
            onChange?.(e);
          },
          size: Math.max((min?.toString() || "").length, inputValue.length || 1) + 1,
          sx: {
            textAlign: "center",
          },
        },
      }}
      sx={{ pr: 0, borderRadius: 0, flex: 1 }}
    />
  );
}

export default function NumberSpinner({
  id: idProp,
  label,
  error,
  helperText,
  size = "medium",
  sx,
  style,
  onValueChange,
  onValueCommitted,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
  ...other
}: BaseNumberField.Root.Props & {
  label?: React.ReactNode;
  size?: "small" | "medium";
  error?: boolean;
  helperText?: string;
  sx?: SxProps<Theme>;
  /** The id of the element that names the input. */
  "aria-labelledby"?: string;
  /** The id of the element that describes the input, besides the helper text. */
  "aria-describedby"?: string;
}) {
  const { t } = useTranslation();
  let id = React.useId();
  if (idProp) {
    id = idProp;
  }
  const helperTextId = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const dirtyRef = React.useRef(false);

  const handleValueChange = React.useCallback(
    (value: number | null, eventDetails: BaseNumberField.Root.ChangeEventDetails) => {
      if (
        eventDetails.reason === "input-change" ||
        eventDetails.reason === "input-clear" ||
        eventDetails.reason === "input-paste"
      ) {
        dirtyRef.current = true;
      }
      onValueChange?.(value, eventDetails);
    },
    [onValueChange],
  );

  const handleValueCommitted = React.useCallback(
    (value: number | null, eventDetails: BaseNumberField.Root.CommitEventDetails) => {
      dirtyRef.current = false;
      onValueCommitted?.(value, eventDetails);
    },
    [onValueCommitted],
  );

  React.useEffect(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    return registerPendingEdit(input, () => {
      if (!dirtyRef.current) {
        return false;
      }
      dirtyRef.current = false;
      input.blur();
      input.focus();
      return true;
    });
  }, []);

  return (
    <BaseNumberField.Root
      style={style}
      {...other}
      onValueChange={handleValueChange}
      onValueCommitted={handleValueCommitted}
      render={(props, state) => (
        <FormControl
          size={size}
          ref={props.ref}
          disabled={state.disabled}
          required={state.required}
          error={error}
          variant="outlined"
          sx={[
            {
              "& .MuiButton-root": {
                borderColor: "divider",
                minWidth: 0,
                bgcolor: "action.hover",
                "&:not(.Mui-disabled)": {
                  color: "text.primary",
                },
              },
            },
            ...(sx ? (Array.isArray(sx) ? sx : [sx]) : []),
          ]}
        >
          {props.children}
        </FormControl>
      )}
    >
      {label && label.toLocaleString().length > 0 && (
        <BaseNumberField.ScrubArea
          render={<Box component="span" sx={{ userSelect: "none", width: "max-content" }} />}
        >
          <FormLabel
            htmlFor={id}
            sx={{
              display: "inline-block",
              cursor: "ew-resize",
              fontSize: "0.875rem",
              color: "text.primary",
              fontWeight: 500,
              lineHeight: 1.5,
              mb: 0.5,
            }}
          >
            {label}
          </FormLabel>
          <BaseNumberField.ScrubAreaCursor>
            <OpenInFullIcon
              fontSize="small"
              sx={{ transform: "translateY(12.5%) rotate(45deg)" }}
            />
          </BaseNumberField.ScrubAreaCursor>
        </BaseNumberField.ScrubArea>
      )}
      <Box sx={{ display: "flex" }}>
        <BaseNumberField.Decrement
          render={
            <Button
              variant="outlined"
              aria-label={t("common.decrease")}
              size={size}
              sx={{
                borderTopRightRadius: 0,
                borderBottomRightRadius: 0,
                borderRight: "0px",
                "&.Mui-disabled": {
                  borderRight: "0px",
                },
              }}
            />
          }
        >
          <RemoveIcon fontSize={size} />
        </BaseNumberField.Decrement>

        <BaseNumberField.Input
          id={id}
          ref={inputRef}
          aria-labelledby={labelledBy}
          aria-describedby={
            [describedBy, helperText && helperTextId].filter(Boolean).join(" ") || undefined
          }
          aria-invalid={error || undefined}
          // Base UI describes the field as "Number field", in English in every language.
          aria-roledescription={undefined}
          render={(props, state) => (
            <NumberSpinnerInput
              inputProps={props}
              inputValue={state.inputValue}
              min={other.min}
              dirtyRef={dirtyRef}
            />
          )}
        />

        <BaseNumberField.Increment
          render={
            <Button
              variant="outlined"
              aria-label={t("common.increase")}
              size={size}
              sx={{
                borderTopLeftRadius: 0,
                borderBottomLeftRadius: 0,
                borderLeft: "0px",
                "&.Mui-disabled": {
                  borderLeft: "0px",
                },
              }}
            />
          }
        >
          <AddIcon fontSize={size} />
        </BaseNumberField.Increment>
      </Box>
      {/* width:0 + minWidth:100% lets a long error message wrap within the control's
          existing width instead of stretching the FormControl (and the spinner) wider. */}
      <FormHelperText
        id={helperTextId}
        sx={{ ml: 0, width: 0, minWidth: "100%", "&:empty": { mt: 0 } }}
      >
        {helperText}
      </FormHelperText>
    </BaseNumberField.Root>
  );
}
