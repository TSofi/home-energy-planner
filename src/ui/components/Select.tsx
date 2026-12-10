import { useId } from "react";
import type { Term } from "../glossary";
import { InfoTip } from "./InfoTip";

interface Props<T extends string> {
  label: string;
  info?: Term;
  hideLabel?: boolean;
  value: T;
  options: readonly T[];
  labels: Partial<Record<T, string>>;
  onChange: (value: T) => void;
}

/** A drop-down list with a label and, if wanted, an "i" button. */
export function Select<T extends string>({ label, info, hideLabel, value, options, labels, onChange }: Props<T>) {
  const id = useId();
  return (
    <span className="field">
      <span className={hideLabel ? "visually-hidden" : "label-row"}>
        <label htmlFor={id}>{label}</label>
        {info && <InfoTip term={info} />}
      </span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o] ?? o}
          </option>
        ))}
      </select>
    </span>
  );
}
