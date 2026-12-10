import { useEffect, useId, useState, type ReactNode } from "react";
import { isValidTime } from "../../engine";

/**
 * Inputs keep their own draft text, so the user can clear a field or type a
 * half-finished value; the project is only updated with valid values.
 */

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  /** Value must be strictly greater than this. */
  above?: number;
  step?: number;
  unit?: string;
  hideLabel?: boolean;
}

export function NumberField({ label, value, onChange, min, above, step = 1, unit, hideLabel }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    if (Number(draft) !== value) setDraft(String(value));
  }, [value]);

  const parsed = Number(draft);
  const valid =
    draft.trim() !== "" &&
    Number.isFinite(parsed) &&
    (min === undefined || parsed >= min) &&
    (above === undefined || parsed > above);

  return (
    <span className="field">
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : undefined}>
        {label}
      </label>
      <span className="field-input">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          min={min ?? above}
          value={draft}
          aria-invalid={!valid}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const n = Number(text);
            if (text.trim() !== "" && Number.isFinite(n) && (min === undefined || n >= min) && (above === undefined || n > above)) {
              onChange(n);
            }
          }}
          onBlur={() => !valid && setDraft(String(value))}
        />
        {unit && <span className="unit">{unit}</span>}
      </span>
    </span>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
  className?: string;
}

export function TextField({ label, value, onChange, hideLabel, className }: TextFieldProps) {
  const id = useId();
  return (
    <span className={`field ${className ?? ""}`}>
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : undefined}>
        {label}
      </label>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

interface TimeFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allow24?: boolean;
}

/** "HH:MM" text input; "24:00" allowed for range ends. */
export function TimeField({ label, value, onChange, allow24 = false }: TimeFieldProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const valid = isValidTime(draft, allow24);

  return (
    <input
      className="time-input"
      type="text"
      inputMode="numeric"
      placeholder="HH:MM"
      maxLength={5}
      aria-label={label}
      aria-invalid={!valid}
      value={draft}
      onChange={(e) => {
        let text = e.target.value.replace(/[^\d:]/g, "");
        // Allow typing "0630" and turn it into "06:30".
        if (/^\d{4}$/.test(text)) text = `${text.slice(0, 2)}:${text.slice(2)}`;
        setDraft(text);
        if (isValidTime(text, allow24)) onChange(text);
      }}
      onBlur={() => !valid && setDraft(value)}
    />
  );
}

export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
