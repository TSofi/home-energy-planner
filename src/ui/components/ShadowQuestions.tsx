import { useState } from "react";
import { COMPASS, SHADOWS, SHADOW_MAKERS, wallCompass, type Compass, type House, type WallShadow } from "../../engine";
import { COMPASS_LABELS, MAKER_LABELS, SHADOW_LABELS } from "../glossary";
import { Dialog } from "./Dialog";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";

interface Props {
  house: House;
  onSave: (shadow: House["shadow"], topFaces: Compass) => void;
}

const SIDES = [0, 1, 2, 3] as const;

/** Says which sides of the house are in shadow, with a button to change it. */
export function ShadowRow({ house, onSave }: Props) {
  const [asking, setAsking] = useState(false);
  const shaded = SIDES.filter((side) => house.shadow[side].when !== "none");
  return (
    <div className="shadow-row">
      <span>
        Trees or houses that shade a whole side of your house:{" "}
        <b>
          {shaded.length === 0
            ? "none"
            : shaded.map((side) => `${COMPASS_LABELS[wallCompass(house.topFaces, side)].toLowerCase()} (${SHADOW_LABELS[house.shadow[side].when].toLowerCase()})`).join(", ")}
        </b>{" "}
        <InfoTip term="houseShadow" />
      </span>
      <button type="button" className="button secondary small-button" onClick={() => setAsking(true)}>
        Change
      </button>
      <span className="muted small">For a single tree open a room in the Room view and press “+ Tree outside”.</span>
      {asking && <ShadowDialog house={house} onSave={onSave} onClose={() => setAsking(false)} />}
    </div>
  );
}

interface FieldsProps {
  label: string;
  value: WallShadow;
  onChange: (value: WallShadow) => void;
}

/** When there is shadow and, if there is some, what makes it. */
export function ShadowFields({ label, value, onChange }: FieldsProps) {
  return (
    <>
      <Select label={label} value={value.when} options={SHADOWS} labels={SHADOW_LABELS} onChange={(when) => onChange({ ...value, when })} />
      {value.when !== "none" && (
        <Select label="What stands there?" info="treeKind" value={value.by} options={SHADOW_MAKERS} labels={MAKER_LABELS} onChange={(by) => onChange({ ...value, by })} />
      )}
    </>
  );
}

/** The house from above, with the questions at each of its four sides. */
function ShadowDialog({ house, onSave, onClose }: Props & { onClose: () => void }) {
  const [shadow, setShadow] = useState(house.shadow);
  const [topFaces, setTopFaces] = useState(house.topFaces);
  const turn = (steps: number) => setTopFaces(COMPASS[(COMPASS.indexOf(topFaces) + steps + 8) % 8]);
  return (
    <Dialog title="Trees and houses around your house" onClose={onClose}>
      <p>Think of your house seen from above. When do trees or other houses keep the sun away from each side? Only count those that will stay.</p>
      <div className="house-plan">
        {SIDES.map((side) => (
          <div key={side} className={`plan-side side-${side}`}>
            <ShadowFields
              label={`${COMPASS_LABELS[wallCompass(topFaces, side)]} side in shadow`}
              value={shadow[side]}
              onChange={(value) => setShadow(shadow.map((s, i) => (i === side ? value : s)) as House["shadow"])}
            />
          </div>
        ))}
        <svg className="plan-house" viewBox="0 0 120 120" aria-hidden="true">
          {SIDES.filter((side) => shadow[side].when !== "none").map((side) => (
            <g key={side} transform={`rotate(${side * 90} 60 60)`}>
              {shadow[side].by === "building" ? (
                <rect className="plan-building" x={34} y={4} width={52} height={18} rx={2} />
              ) : (
                [38, 60, 82].map((x) => <circle key={x} className={`plan-tree ${shadow[side].by}`} cx={x} cy={13} r={10} />)
              )}
            </g>
          ))}
          <rect x={32} y={32} width={56} height={56} rx={3} />
          <text x={60} y={64} textAnchor="middle">
            House
          </text>
        </svg>
      </div>
      <p className="turn-house">
        <span>The app cannot know how your house stands. Directions wrong? Turn it:</span>
        <button type="button" className="button secondary small-button" aria-label="Turn the house to the left" onClick={() => turn(1)}>
          ⟲
        </button>
        <button type="button" className="button secondary small-button" aria-label="Turn the house to the right" onClick={() => turn(-1)}>
          ⟳
        </button>
        <InfoTip term="roofDirection" />
      </p>
      <p className="muted small">Is one room different, for example high above the trees? Open it in the Room view, click the wall and change it there.</p>
      <div className="dialog-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            onSave(shadow, topFaces);
            onClose();
          }}
        >
          Save
        </button>
        <button type="button" className="button secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
