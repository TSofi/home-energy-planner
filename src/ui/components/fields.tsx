import { useEffect, useId, useState, type ReactNode } from "react";
import { isValidTime } from "../../engine";
import type { Term } from "../glossary";
import { InfoTip } from "./InfoTip";

/**
 * Inputs keep their own draft text, so the user can clear a field or type a
 * half-finished value; the project is only updated with valid values.
 */

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Value must be strictly greater than this. */
  above?: number;
  step?: number;
  unit?: string;
  hideLabel?: boolean;
  /** Only whole numbers. */
  integer?: boolean;
  /** Shows at most this many decimals; the value keeps its precision until it is edited. */
  decimals?: number;
  /** Adds an "i" button that explains this word. */
  info?: Term;
}

export function NumberField({ label, value, onChange, min, max, above, step = 1, unit, hideLabel, info, integer, decimals = 6 }: NumberFieldProps) {
  const id = useId();
  const shown = String(Number(value.toFixed(decimals)));
  const [draft, setDraft] = useState(shown);

  useEffect(() => {
    if (Number(Number(draft).toFixed(decimals)) !== Number(shown) || draft.trim() === "") setDraft(shown);
  }, [value]);

  const isValid = (text: string) => {
    const n = Number(text);
    return (
      text.trim() !== "" &&
      Number.isFinite(n) &&
      (!integer || Number.isInteger(n)) &&
      (min === undefined || n >= min) &&
      (max === undefined || n <= max) &&
      (above === undefined || n > above)
    );
  };
  const valid = isValid(draft);

  return (
    <span className="field">
      <span className={hideLabel ? "visually-hidden" : "label-row"}>
        <label htmlFor={id}>{label}</label>
        {info && <InfoTip term={info} />}
      </span>
      <span className="field-input">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          min={min ?? above}
          max={max}
          value={draft}
          aria-invalid={!valid}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            if (isValid(text)) onChange(Number(text));
          }}
          onBlur={() => !valid && setDraft(shown)}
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
