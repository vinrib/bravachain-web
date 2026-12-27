import { ChevronDown } from "lucide-react";
import { controlClass, controlErrorClass, controlFocusClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
}

/**
 * Native select. An empty value shows the `placeholder`; a value out of the
 * options is added to them as it is, so that a stored one is never hidden.
 */
export function Select({
  options,
  placeholder,
  value,
  onValueChange,
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"select">, "value" | "onChange" | "children"> & {
  options: readonly SelectOption[];
  placeholder?: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const unknown = value !== "" && !options.some((option) => option.value === value);
  return (
    <div className={cn("relative min-w-0", className)}>
      <select
        className={cn(
          controlClass,
          controlFocusClass,
          "h-12 w-full cursor-pointer appearance-none truncate pl-3.5 pr-9",
          props["aria-invalid"] && controlErrorClass,
        )}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        {...props}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        {unknown && <option value={value}>{value}</option>}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}
