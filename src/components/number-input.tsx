"use client";

import { useState } from "react";
import { cn } from "@/lib/format";
import { inputText, numberError, textOfValue, valueOfText, type NumberRule } from "@/lib/number-input";

type Props = NumberRule & {
  value: number | null | undefined;
  onValueChange: (value: number | null) => void;
  currency?: boolean;
  id?: string;
  name?: string;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  error?: string | null;
  showError?: boolean;
  autoComplete?: string;
  maxLength?: number;
  "aria-label"?: string;
  "aria-describedby"?: string;
  onBlur?: () => void;
};

export function NumberInput({
  value,
  onValueChange,
  currency = false,
  min,
  max,
  required = true,
  id,
  name,
  className,
  placeholder,
  disabled,
  error,
  showError = true,
  autoComplete = "off",
  maxLength,
  onBlur,
  ...aria
}: Props) {
  const [text, setText] = useState(() => textOfValue(value, currency));
  const [synced, setSynced] = useState<number | null | undefined>(value);
  const [touched, setTouched] = useState(false);

  if (value !== synced) {
    setSynced(value);
    if (valueOfText(text) !== (value ?? null)) setText(textOfValue(value, currency));
  }

  const local = touched ? numberError(valueOfText(text), { min, max, required }, currency) : null;
  const message = error ?? local;
  const errorId = id ? `${id}-error` : undefined;

  return (
    <div>
      <div className="relative">
        {currency && <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink/55">Rp</span>}
        <input
          id={id}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete={autoComplete}
          enterKeyHint="done"
          maxLength={maxLength}
          className={cn("input tabular-nums", currency && "pl-10", className)}
          placeholder={placeholder}
          disabled={disabled}
          value={text}
          aria-invalid={!!message}
          aria-describedby={[aria["aria-describedby"], message ? errorId : undefined].filter(Boolean).join(" ") || undefined}
          aria-label={aria["aria-label"]}
          onChange={(e) => {
            const next = inputText(e.target.value, currency);
            const parsed = valueOfText(next);
            setText(next);
            setSynced(parsed);
            onValueChange(parsed);
          }}
          onBlur={() => {
            setTouched(true);
            onBlur?.();
          }}
        />
      </div>
      {showError && message && (
        <p id={errorId} className="mt-1 text-xs font-medium text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
