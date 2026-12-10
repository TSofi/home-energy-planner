import { useState } from "react";
import { COMPASS, SHADOWS, type Compass, type House, type PanelGroup, type PanelPlace, type SolarPanels } from "../../engine";
import {
  BEST,
  directionOf,
  directionText,
  distribute,
  extraPlace,
  houseTurnedFor,
  placeShare,
  ratingOf,
  roofDirections,
  roofPlaces,
  roomsUnderRoof,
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
import { RoofChoice } from "./RoofChoice";
import { Select } from "./Select";

interface Props {
  house: House;
  solar: SolarPanels;
  /** `topFaces`: where the house has to stand so that its rooms fit to the roof. */
  onSave: (groups: PanelGroup[], topFaces: Compass) => void;
  onClose: () => void;
}

const STEPS = ["Your places", "Sun and shadow", "The best places"] as const;
const DEFAULT_KW = 5;

const EXTRA: { place: Exclude<PanelPlace, "roof" | "flat">; label: string }[] = [
  { place: "garage", label: "Roof of a separate garage, shed or carport" },
  { place: "garden", label: "Free space in the garden" },
  { place: "wall", label: "A wall or balcony" },
  { place: "other", label: "Somewhere else" },
];

/** What was answered about the roof before; null = nothing yet. The app never guesses it. */
function answeredRoof(groups: PanelGroup[]): RoofKind | null {
  const sides = groups.filter((g) => g.place === "roof").length;
  return sides > 2 ? "four" : sides > 0 ? "two" : groups.some((g) => g.place === "flat") ? "flat" : groups.length > 0 ? "none" : null;
}

/** Three short steps: which places a house has, what they are like, and where the panels should go. */
export function SolarQuestions({ house, solar, onSave, onClose }: Props) {
  const [step, setStep] = useState(0);
  // A place whose size is not known comes from before the questions; the roof answer replaces it.
  const answered = solar.groups.filter((g) => g.areaM2 !== null);
  const [roof, setRoof] = useState(() => answeredRoof(answered));
  const [first, setFirst] = useState(() => roof && directionOf(roof, answered.filter((g) => g.place === "roof").map((g) => g.faces)));
  const [turnHouse, setTurnHouse] = useState(true);
  const [groups, setGroups] = useState<PanelGroup[]>(answered);
  const [wantedKW, setWantedKW] = useState(() => totalKW(solar) || DEFAULT_KW);
  const isRoof = (g: PanelGroup) => g.place === "roof" || g.place === "flat";
  const hasSlopes = roof !== null && roofDirections(roof).length > 0;
  const roofDone = roof !== null && (!hasSlopes || first !== null || groups.some((g) => g.place === "roof"));
  const attics = roomsUnderRoof(house);
  /** The house as it has to stand so that its rooms under the roof fit to the answer. */
  const topFaces = roof === "two" && first && attics.length > 0 ? houseTurnedFor(house, first) : house.topFaces;

  const answerRoof = (kind: RoofKind, direction: Compass | null) => {
    const known = direction && roofDirections(kind).includes(direction) ? direction : null;
    setRoof(kind);
    setFirst(known);
    const done = known !== null || roofDirections(kind).length === 0;
    setGroups([...(done ? roofPlaces(house, kind, known ?? "N") : []), ...groups.filter((g) => !isRoof(g))]);
  };
  const toggle = (place: (typeof EXTRA)[number]["place"]) =>
    setGroups(groups.some((g) => g.place === place) ? groups.filter((g) => g.place !== place) : [...groups, extraPlace(house, place)]);
  const update = (id: string, patch: Partial<PanelGroup>) => setGroups(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const next = () => {
    if (step === 1) setGroups(distribute(groups, wantedKW));
    setStep(step + 1);
  };

  return (
    <Dialog title="Where could you put solar panels?" onClose={onClose}>
      <ol className="steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <RoofChoice value={roof} onChange={(kind) => answerRoof(kind, first)} />
          {roof !== null && hasSlopes && (
            <div className="roof-direction">
              <Select
                label="Where do the sloped sides look?"
                info="roofDirection"
                value={first ?? ""}
                options={["", ...roofDirections(roof)]}
                labels={{ "": "Please choose…", ...Object.fromEntries(roofDirections(roof).map((c) => [c, directionText(roof, c)])) }}
                onChange={(c) => answerRoof(roof, c === "" ? null : c)}
              />
            </div>
          )}
          {topFaces !== house.topFaces && (
            <label className="season-choice">
              <input type="checkbox" checked={turnHouse} onChange={(e) => setTurnHouse(e.target.checked)} />
              <span>
                Turn my rooms the same way
                <span className="muted small">
                  {attics.map((r) => `“${r.name}”`).join(" and ")} is drawn under a roof that looks another way. Then the windows get the right sun too.
                </span>
              </span>
            </label>
          )}
          <fieldset className="season-choices">
            <legend>Where else could panels stand? Tick all places you have.</legend>
            {EXTRA.map(({ place, label }) => (
              <label key={place} className="check">
                <input type="checkbox" checked={groups.some((g) => g.place === place)} onChange={() => toggle(place)} />
                {label}
              </label>
            ))}
          </fieldset>
          {(!roofDone || groups.length === 0) && (
            <p className="muted">{roof === null ? "Choose your roof first." : !roofDone ? "Choose where the roof looks." : "Choose at least one place."}</p>
          )}
        </>
      )}

      {step === 1 && (
        <>
          <p>
            When do trees or other houses keep the sun away? Only count those that will stay. <InfoTip term="solarPlace" />
          </p>
          {groups.map((g) => (
            <fieldset key={g.id} className="solar-place">
              <legend>{g.name || "Place without a name"}</legend>
              {!isRoof(g) && <TextField label="Name" value={g.name} onChange={(name) => update(g.id, { name })} />}
              <Select label="In shadow" value={g.shadow} options={SHADOWS} labels={SHADOW_LABELS} onChange={(shadow) => update(g.id, { shadow })} />
              <NumberField label="Free space, about" unit="m²" value={g.areaM2 ?? 0} min={0} onChange={(areaM2) => update(g.id, { areaM2 })} />
              <Select label="Looks to the" value={g.faces} options={COMPASS} labels={COMPASS_LABELS} onChange={(faces) => update(g.id, { faces })} />
              <NumberField label="Slope" info="solarSlope" unit="°" value={g.tiltDeg} min={0} max={90} onChange={(tiltDeg) => update(g.id, { tiltDeg })} />
            </fieldset>
          ))}
        </>
      )}

      {step === 2 && <Recommendation groups={groups} wantedKW={wantedKW} onWanted={(kW) => (setWantedKW(kW), setGroups(distribute(groups, kW)))} onUpdate={update} />}

      <div className="dialog-actions">
        {step < 2 ? (
          <button type="button" className="button" disabled={!roofDone || groups.length === 0 || groups.some((g) => g.name.trim() === "")} onClick={next}>
            Next
          </button>
        ) : (
          <button
            type="button"
            className="button"
            onClick={() => {
              onSave(groups, turnHouse ? topFaces : house.topFaces);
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
        100% is the best place there can be: it looks to the {COMPASS_LABELS[BEST.faces].toLowerCase()}, has a slope of {BEST.tiltDeg}° and is never in shadow.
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
