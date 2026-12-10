import { ROOF_KINDS, ROOF_LABELS, type RoofKind } from "../../domain/solarPlaces";

interface Props {
  /** null = not answered yet. */
  value: RoofKind | null;
  onChange: (kind: RoofKind) => void;
}

/** The kinds of roofs as small pictures, so that nobody needs to know their names. */
export function RoofChoice({ value, onChange }: Props) {
  return (
    <fieldset className="roof-choice">
      <legend>Which roof does your house have?</legend>
      {ROOF_KINDS.map((kind) => (
        <label key={kind} className="roof-card">
          <input type="radio" name="roof" checked={kind === value} onChange={() => onChange(kind)} />
          <RoofPicture kind={kind} />
          <span>{ROOF_LABELS[kind]}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** A house seen from a corner; only the roof differs. */
function RoofPicture({ kind }: { kind: RoofKind }) {
  return (
    <svg viewBox="0 0 90 76" aria-hidden="true">
      <g>
        <polygon className="house-wall" points="10,38 45,52 45,74 10,60" />
        <polygon className="house-wall dark" points="45,52 80,38 80,60 45,74" />
        {kind === "flat" || kind === "none" ? (
          <polygon className={kind === "flat" ? "house-roof" : "house-roof empty"} points="10,38 45,52 80,38 45,24" />
        ) : kind === "four" ? (
          <>
            <polygon className="house-roof" points="7,38 45,54 45,12" />
            <polygon className="house-roof dark" points="45,54 83,38 45,12" />
          </>
        ) : (
          <>
            <polygon className="house-wall dark" points="45,52 80,38 62.5,22" />
            <polygon className="house-roof" points="7,39 45,54.5 64,21 27.5,6" />
          </>
        )}
      </g>
    </svg>
  );
}
