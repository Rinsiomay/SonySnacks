import { ChevronDown } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";

interface FieldContent {
  label: ReactNode;
  hint?: string;
  error?: string;
  fieldClassName?: string;
}

interface FieldAttributes {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: ComponentProps<"input">["aria-invalid"];
}

interface FieldProps extends FieldContent {
  id?: string;
  required?: boolean;
  describedBy?: string;
  invalid?: FieldAttributes["aria-invalid"];
  children: (attributes: FieldAttributes) => ReactNode;
}

export function Field({
  label,
  hint,
  error,
  fieldClassName,
  id,
  required,
  describedBy,
  invalid,
  children,
}: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const message = error || hint;
  const messageId = message ? `${controlId}-message` : undefined;
  const descriptions = [describedBy, messageId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={["min-w-0 space-y-asah-6 rounded-2xl border border-asah-line bg-asah-white p-asah-12 font-asah-sans", fieldClassName].filter(Boolean).join(" ")}>
      <label htmlFor={controlId} className="block text-[13px] leading-snug font-semibold text-asah-ink">
        {label}{required && <span aria-hidden="true"> *</span>}
      </label>
      {children({
        id: controlId,
        "aria-describedby": descriptions,
        "aria-invalid": error ? true : invalid,
      })}
      {message && (
        <p id={messageId} className={`text-xs leading-snug ${error ? "text-asah-error" : "text-asah-text-secondary"}`}>
          {message}
        </p>
      )}
    </div>
  );
}

interface ControlFrameProps {
  leading?: ReactNode;
  trailing?: ReactNode;
  multiline?: boolean;
  invalid?: FieldAttributes["aria-invalid"];
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

function ControlFrame({ leading, trailing, invalid, disabled, multiline, className, children }: ControlFrameProps) {
  const isInvalid = Boolean(invalid && invalid !== "false");
  return (
    <div className={[
      "relative flex rounded-lg border focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-asah-blue",
      multiline ? "min-h-24" : "min-h-[46px] items-center",
      isInvalid ? "border-asah-error" : "border-asah-muted",
      disabled ? "bg-asah-surface opacity-65" : "bg-asah-white",
      className,
    ].join(" ")}>
      {leading != null && (
        <span aria-hidden="true" className="pointer-events-none shrink-0 ps-asah-12 text-xs font-semibold text-asah-text-secondary">{leading}</span>
      )}
      {children}
      {trailing != null && (
        <span aria-hidden="true" className="pointer-events-none shrink-0 pe-asah-12 text-xs font-medium text-asah-text-secondary">{trailing}</span>
      )}
    </div>
  );
}

const controlClass = "min-w-0 flex-1 bg-transparent px-asah-12 text-sm font-medium text-asah-ink outline-none placeholder:text-asah-text-secondary disabled:cursor-default";

type DecorativeContent = { leading?: ReactNode; trailing?: ReactNode };
export type TextFieldProps = ComponentProps<"input"> & FieldContent & DecorativeContent & {
  endControl?: ReactNode;
  controlClassName?: string;
};
export type SelectFieldProps = ComponentProps<"select"> & FieldContent & DecorativeContent & { controlClassName?: string };
export type TextAreaFieldProps = ComponentProps<"textarea"> & FieldContent;

export function TextField({
  label, hint, error, fieldClassName, id, required, className, controlClassName, leading, trailing, endControl, disabled,
  "aria-describedby": describedBy, "aria-invalid": invalid, ...props
}: TextFieldProps) {
  return (
    <Field {...{ label, hint, error, fieldClassName, id, required, describedBy, invalid }}>
      {(attributes) => (
        <ControlFrame leading={leading} trailing={trailing} invalid={attributes["aria-invalid"]} disabled={disabled} className={controlClassName}>
          <input {...props} {...attributes} required={required} disabled={disabled}
            className={`${controlClass} min-h-[44px] ${className ?? ""}`} />
          {endControl}
        </ControlFrame>
      )}
    </Field>
  );
}

export function SelectField({
  label, hint, error, fieldClassName, id, required, className, controlClassName, leading, trailing, disabled, children,
  "aria-describedby": describedBy, "aria-invalid": invalid, ...props
}: SelectFieldProps) {
  return (
    <Field {...{ label, hint, error, fieldClassName, id, required, describedBy, invalid }}>
      {(attributes) => (
        <ControlFrame leading={leading} invalid={attributes["aria-invalid"]} disabled={disabled} className={controlClassName}>
          <select {...props} {...attributes} required={required} disabled={disabled}
            className={`${controlClass} min-h-[44px] appearance-none pe-asah-40 ${className ?? ""}`}>
            {children}
          </select>
          <span aria-hidden="true" className="pointer-events-none absolute end-asah-12 flex items-center text-asah-text-secondary">
            {trailing ?? <ChevronDown size={16} />}
          </span>
        </ControlFrame>
      )}
    </Field>
  );
}

export function TextAreaField({
  label, hint, error, fieldClassName, id, required, className, disabled,
  "aria-describedby": describedBy, "aria-invalid": invalid, ...props
}: TextAreaFieldProps) {
  return (
    <Field {...{ label, hint, error, fieldClassName, id, required, describedBy, invalid }}>
      {(attributes) => (
        <ControlFrame multiline invalid={attributes["aria-invalid"]} disabled={disabled}>
          <textarea {...props} {...attributes} required={required} disabled={disabled}
            className={`${controlClass} min-h-24 resize-y py-asah-12 ${className ?? ""}`} />
        </ControlFrame>
      )}
    </Field>
  );
}
