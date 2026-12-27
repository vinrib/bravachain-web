import { CircleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Rings instead of borders: globals.css sets the color of every border. */
export const controlClass =
  "rounded-xl bg-input text-sm text-foreground ring-1 ring-inset ring-muted-foreground/35 transition-shadow";
export const controlFocusClass = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const controlErrorClass = "ring-destructive";

export interface FieldMessages {
  /** Shown in red, and marks the control as invalid. */
  error?: string | null;
  hint?: string;
  /** Beside the label, such as a character count. */
  aside?: React.ReactNode;
}

/** Ids and state that tie a control to its label and messages. */
export function fieldAria(id: string, { error, hint, aside }: FieldMessages) {
  const described = [error && `${id}-error`, aside && `${id}-aside`, hint && `${id}-hint`]
    .filter(Boolean)
    .join(" ");
  return {
    id,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": described || undefined,
  };
}

export function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={`${id}-error`} className="flex items-start gap-1.5 text-[13px] font-semibold text-destructive">
      <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Label, messages and the control itself, which takes the attributes given by
 * {@link fieldAria} with the same `id`.
 */
export function Field({
  id,
  label,
  labelNote,
  strong = false,
  badge,
  error,
  hint,
  aside,
  className,
  children,
}: FieldMessages & {
  id: string;
  label: string;
  /** Lighter text after the label. */
  labelNote?: string;
  /** For the questions, which stand out from the plain data. */
  strong?: boolean;
  badge?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label
          id={`${id}-label`}
          htmlFor={id}
          className={cn(
            "text-[13.5px]",
            strong ? "font-bold text-foreground" : "font-semibold text-muted-foreground",
          )}
        >
          {label}
          {labelNote && <span className="font-normal text-muted-foreground"> · {labelNote}</span>}
        </label>
        {badge && <Badge className="font-semibold">{badge}</Badge>}
        {aside && (
          <span id={`${id}-aside`} className="ml-auto text-[13px] text-muted-foreground">
            {aside}
          </span>
        )}
      </div>
      {children}
      {error && <FieldError id={id}>{error}</FieldError>}
      {hint && (
        <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
