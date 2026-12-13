import { useRef, type RefObject } from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";

export function normalizeSearch(text: string) {
  return text
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/œ/g, "oe")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function DeskSearch({
  label,
  placeholder = label,
  value,
  onChange,
  inputRef,
  type = "search",
}: {
  label: string;
  type?: "search" | "text";
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const field = inputRef ?? ref;
  const clear = () => {
    onChange("");
    field.current?.focus();
  };
  return (
    <div className="search-input desk-search">
      <MagnifyingGlass size={18} aria-hidden />
      <input
        ref={field}
        type={type}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.stopPropagation();
            event.preventDefault();
            clear();
          }
        }}
      />
      {value && (
        <button type="button" aria-label="Effacer la recherche" onClick={clear}>
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}
