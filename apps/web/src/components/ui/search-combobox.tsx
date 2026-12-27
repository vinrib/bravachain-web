"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { controlClass, controlErrorClass } from "@/components/ui/field";
import { searchOptions, type SearchOption } from "@/lib/search";
import { cn } from "@/lib/utils";

/**
 * Text field that searches a list and chooses from it (ARIA combobox with a
 * listbox). What is typed is only a search: leaving the field gives back the
 * chosen one. Goes inside a `Field`, with its `fieldAria`.
 *
 * For several choices, keep `shownValue` empty and give only the options that
 * are left; the chosen ones are shown by the caller.
 */
export function SearchCombobox({
  id,
  options,
  value,
  shownValue,
  onSelect,
  onClear,
  placeholder,
  labels,
  showValues = false,
  inline = false,
  ...aria
}: {
  id: string;
  options: readonly SearchOption[];
  /** Chosen option, if any. */
  value: string;
  /** What the field shows while nothing is being searched. */
  shownValue: string;
  onSelect: (value: string) => void;
  /** Called when the field is left empty. Without it, the choice is kept. */
  onClear?: () => void;
  placeholder?: string;
  labels: { empty: string; results: (count: number) => string };
  /** Shows the value of each option beside its label. */
  showValues?: boolean;
  /** Opens the list in the page, instead of over it. */
  inline?: boolean;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLUListElement>(null);

  const found = open ? searchOptions(options, query ?? "") : [];
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const highlighted = active < found.length ? active : -1;

  useEffect(() => {
    if (highlighted < 0) return;
    // Optional call: jsdom has no scrolling.
    list.current?.children[highlighted]?.scrollIntoView?.({ block: "nearest" });
  }, [highlighted]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(option: SearchOption) {
    setQuery(null);
    close();
    onSelect(option.value);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    // Composing an accented letter also sends keys.
    if (event.nativeEvent.isComposing) return;
    const last = (open ? found : options).length - 1;
    const moves: Record<string, number> = {
      ArrowDown: highlighted >= last ? 0 : highlighted + 1,
      ArrowUp: highlighted <= 0 ? last : highlighted - 1,
      ...(open ? { Home: 0, End: last } : null),
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setOpen(true);
      setActive(next);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = found[highlighted];
      if (option) choose(option);
    } else if (event.key === "Escape") {
      if (open) close();
      else setQuery(null);
    }
  }

  return (
    <div className="relative min-w-0">
      <div
        className={cn(
          controlClass,
          "flex h-12 items-center gap-2.5 px-3.5 focus-within:ring-2 focus-within:ring-ring",
          aria["aria-invalid"] && controlErrorClass,
        )}
      >
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          {...aria}
          id={id}
          role="combobox"
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={highlighted >= 0 ? optionId(highlighted) : undefined}
          className="h-full min-w-0 flex-1 truncate bg-transparent placeholder:text-muted-foreground focus:outline-none"
          placeholder={placeholder}
          value={query ?? shownValue}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(event.target.value.trim() ? 0 : -1);
          }}
          onFocus={(event) => event.target.select()}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (query !== null && !query.trim() && value) onClear?.();
            setQuery(null);
            close();
          }}
        />
      </div>

      {open && (
        <div
          className={cn(
            "overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-border",
            inline ? "mt-1.5" : "absolute inset-x-0 top-full z-30 mt-1.5 shadow-lg",
          )}
          // The field keeps the focus while the list is clicked or scrolled.
          onMouseDown={(event) => event.preventDefault()}
        >
          {found.length === 0 ? (
            <p className="px-3.5 py-3 text-sm text-muted-foreground">{labels.empty}</p>
          ) : (
            <ul
              ref={list}
              id={listId}
              role="listbox"
              aria-labelledby={`${id}-label`}
              className="max-h-[286px] divide-y divide-border overflow-y-auto"
            >
              {found.map((option, index) => (
                <li
                  key={option.value}
                  id={optionId(index)}
                  role="option"
                  aria-selected={option.value === value}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex min-h-[44px] cursor-pointer items-center gap-5 px-3.5 py-2.5 text-sm text-foreground hover:bg-muted",
                    index === highlighted && "bg-muted",
                    option.value === value && "font-semibold",
                  )}
                >
                  {showValues && <span className="font-mono font-medium">{option.value}</span>}
                  <span className="min-w-0">{option.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {open && query?.trim() ? labels.results(found.length) : ""}
      </p>
    </div>
  );
}
