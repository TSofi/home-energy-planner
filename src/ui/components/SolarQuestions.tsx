import { useState } from "react";
import { COMPASS, SHADOWS, type House, type PanelGroup, type PanelPlace, type SolarPanels } from "../../engine";
import {
  BEST,
  ROOF_KINDS,
  distribute,
  extraPlace,
  isRoofKnown,
  placeShare,
  ratingOf,
  roofKindLabels,
  roofPlaces,
  spaceKW,
  totalKW,
  yearPerKW,
  type RoofKind,
} from "../../domain/solarPlaces";
import { SOLAR_RANGE } from "../../domain/validate";
import { COMPASS_LABELS, SHADOW_LABELS } from "../glossary";
import { Dialog } from "./Dialog";
import { NumberField, TextField } from "./fields";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";

interface Props {
  house: House;
  solar: SolarPanels;
  onSave: (groups: PanelGroup[]) => void;
  onClose: () => void;
}

const STEPS = ["Where is space?", "What is it like there?", "The best places"] as const;
const DEFAULT_KW = 5;

const EXTRA: { place: Exclude<PanelPlace, "roof" | "flat">; label: string }[] = [
  { place: "garage", label: "Roof of a separate garage, shed or carport" },
  { place: "garden", label: "Free space in the garden" },
  { place: "wall", label: "A wall or balcony" },
  { place: "other", label: "Somewhere else" },
];

/** Which answer about the roof fits the places that are already known. */
function knownRoof(house: House, groups: PanelGroup[]): RoofKind {
  const roof = groups.filter((g) => g.place === "roof");
  if (groups.some((g) => g.place === "flat")) return "flat";
  if (isRoofKnown(house)) return "known";
  if (roof.length >= 3) return "four";
  const a = roofPlaces(house, "sidesA").map((g) => g.faces);
  // Without an answer, the pair of sides that gets more sun.
  if (roof.length === 0 || roof.every((g) => g.areaM2 === null)) {
    const best = (kind: RoofKind) => Math.max(...roofPlaces(house, kind).map(placeShare));
    return best("sidesA") >= best("sidesB") ? "sidesA" : "sidesB";
  }
  return roof.every((g) => a.includes(g.faces)) ? "sidesA" : "sidesB";
}

/** Three short steps: which places a house has, what they are like, and where the panels should go. */
export function SolarQuestions({ house, solar, onSave, onClose }: Props) {
  const [step, setStep] = useState(0);
  const [roof, setRoof] = useState<RoofKind>(() => knownRoof(house, solar.groups));
  // A place whose size is not known comes from before the questions; the roof answer replaces it.
  const answered = solar.groups.filter((g) => g.areaM2 !== null);
  const [groups, setGroups] = useState<PanelGroup[]>(() => (answered.length > 0 ? answered : roofPlaces(house, roof)));
  const [wantedKW, setWantedKW] = useState(() => totalKW(solar) || DEFAULT_KW);
  const isRoof = (g: PanelGroup) => g.place === "roof" || g.place === "flat";
  const labels = roofKindLabels(house);

  const changeRoof = (kind: RoofKind) => {
    setRoof(kind);
    setGroups([...roofPlaces(house, kind), ...groups.filter((g) => !isRoof(g))]);
  };
  const toggle = (place: (typeof EXTRA)[number]["place"]) =>
    setGroups(groups.some((g) => g.place === place) ? groups.filter((g) => g.place !== place) : [...groups, extraPlace(house, place)]);
  const update = (id: string, patch: Partial<PanelGroup>) => setGroups(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const next = () => {
    if (step === 1) setGroups(distribute(groups, wantedKW));
    setStep(step + 1);
  };

  return (
    <Dialog title="Where can solar panels be?" onClose={onClose}>
      <ol className="steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <Select label="What is the roof of the house like?" value={roof} options={ROOF_KINDS.filter((k) => labels[k])} labels={labels} onChange={changeRoof} />
          <fieldset className="season-choices">
            <legend>Other places that belong to you</legend>
            {EXTRA.map(({ place, label }) => (
              <label key={place} className="check">
                <input type="checkbox" checked={groups.some((g) => g.place === place)} onChange={() => toggle(place)} />
                {label}
              </label>
            ))}
          </fieldset>
          {groups.length === 0 && <p className="muted">Choose at least one place.</p>}
        </>
      )}

      {step === 1 && (
        <>
          <p>
            Look at each place. Shadow of trees or houses that will stay is important. <InfoTip term="solarPlace" />
          </p>
          {groups.map((g) => (
            <fieldset key={g.id} className="solar-place">
              <legend>{g.name || "Place without a name"}</legend>
              {!isRoof(g) && <TextField label="Name" value={g.name} onChange={(name) => update(g.id, { name })} />}
              <Select label="Do trees or houses throw shadow on it?" value={g.shadow} options={SHADOWS} labels={SHADOW_LABELS} onChange={(shadow) => update(g.id, { shadow })} />
              <NumberField label="Free space" unit="m²" value={g.areaM2 ?? 0} min={0} onChange={(areaM2) => update(g.id, { areaM2 })} />
              <Select label="Faces" value={g.faces} options={COMPASS} labels={COMPASS_LABELS} onChange={(faces) => update(g.id, { faces })} />
              <NumberField label="Slope" info="solarSlope" unit="°" value={g.tiltDeg} min={0} max={90} onChange={(tiltDeg) => update(g.id, { tiltDeg })} />
            </fieldset>
          ))}
        </>
      )}

      {step === 2 && <Recommendation groups={groups} wantedKW={wantedKW} onWanted={(kW) => (setWantedKW(kW), setGroups(distribute(groups, kW)))} onUpdate={update} />}

      <div className="dialog-actions">
        {step < 2 ? (
          <button type="button" className="button" disabled={groups.length === 0 || groups.some((g) => g.name.trim() === "")} onClick={next}>
            Next
          </button>
        ) : (
          <button
            type="button"
            className="button"
            onClick={() => {
              onSave(groups);
              onClose();
            }}
          >
            Use these panels
          </button>
        )}
        {step > 0 && (
          <button type="button" className="button secondary" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <button type="button" className="button secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

interface RecommendationProps {
  groups: PanelGroup[];
  wantedKW: number;
  onWanted: (kW: number) => void;
  onUpdate: (id: string, patch: Partial<PanelGroup>) => void;
}

function Recommendation({ groups, wantedKW, onWanted, onUpdate }: RecommendationProps) {
  const list = groups.map((g) => ({ g, share: placeShare(g), space: spaceKW(g), kWh: yearPerKW(g) * g.peakKW })).sort((a, b) => b.share - a.share);
  const fits = Math.round(list.reduce((sum, x) => sum + (ratingOf(x.share) === "not worth it" ? 0 : (x.space ?? 0)), 0) * 10) / 10;
  const total = totalKW({ groups });
  return (
    <>
      <p>
        The best place of all faces {COMPASS_LABELS[BEST.faces].toLowerCase()} with a slope of {BEST.tiltDeg}° and no shadow. Compared with it:
      </p>
      <div className="climate-fields">
        <NumberField label="Panels you want" info="solarPower" unit="kW" value={wantedKW} min={0.1} max={SOLAR_RANGE.max} step={0.5} onChange={onWanted} />
        <button type="button" className="button secondary" disabled={fits <= 0} onClick={() => onWanted(fits)}>
          All that fits ({fits} kW)
        </button>
      </div>
      <table className="data-table finder">
        <thead>
          <tr>
            <th>Place</th>
            <th>How good</th>
            <th className="num">Space for</th>
            <th className="num">Panels here</th>
            <th className="num">In a year</th>
          </tr>
        </thead>
        <tbody>
          {list.map(({ g, share, space, kWh }) => (
            <tr key={g.id}>
              <td>
                {g.name}
                <div className="muted small">
                  {COMPASS_LABELS[g.faces]}, {g.tiltDeg}°{g.shadow !== "none" && `, shadow ${SHADOW_LABELS[g.shadow].toLowerCase()}`}
                </div>
              </td>
              <td>
                <b>{Math.round(share * 100)}%</b> {ratingOf(share)}
              </td>
              <td className="num">{space === null ? "–" : `${space} kW`}</td>
              <td className="num">
                <NumberField
                  label={`Panels: ${g.name}`}
                  hideLabel
                  unit="kW"
                  value={g.peakKW}
                  min={0}
                  max={space ?? SOLAR_RANGE.max}
                  step={0.1}
                  onChange={(peakKW) => onUpdate(g.id, { peakKW })}
                />
              </td>
              <td className="num">{Math.round(kWh)} kWh</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>Together</th>
            <th className="num">{total} kW</th>
            <th className="num">{Math.round(list.reduce((sum, x) => sum + x.kWh, 0))} kWh</th>
          </tr>
        </tfoot>
      </table>
      {total < wantedKW - 0.05 && (
        <p className="warning small">
          Only {total} kW fit in places that are worth it. {fits > total ? "" : "More space or less shadow would help."}
        </p>
      )}
    </>
  );
}
