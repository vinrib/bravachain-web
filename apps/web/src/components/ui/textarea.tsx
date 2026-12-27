import { controlClass, controlErrorClass, controlFocusClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Goes inside a `Field`, with its `fieldAria`. */
export function Textarea({ className, ...props }: React.ComponentPropsWithoutRef<"textarea">) {
  return (
    <textarea
      className={cn(
        controlClass,
        controlFocusClass,
        "block w-full resize-y px-3.5 py-2.5 leading-relaxed placeholder:text-muted-foreground",
        props["aria-invalid"] && controlErrorClass,
        className,
      )}
      {...props}
    />
  );
}
