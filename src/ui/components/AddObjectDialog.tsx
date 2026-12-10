import { useEffect, useRef, useState } from "react";
import { burnsFuelOnly, hasElectricity, isFurniture, sourcesFor, type Appliance, type ApplianceType, type House } from "../../engine";
import { CATALOG, CATEGORIES, GARDEN_TYPES, type CatalogItem } from "../../domain/catalog";
import { newAppliance } from "../../domain/factories";
import { newApplianceFor } from "../state/projectReducer";
import { NumberField, TextField } from "./fields";
import { HeatShareField, WhenField } from "./ObjectFields";

interface Props {
  house: House;
  /** Name of the room, or null for the garden. */
  roomName: string | null;
  onAdd: (appliance: Appliance) => void;
  label?: string;
}

/** "+ Add object" button with a window to choose from a list or to describe an own object. */
export function AddObjectButton({ house, roomName, onAdd, label = "+ Add object" }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button secondary" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <AddObjectDialog
          house={house}
          roomName={roomName}
          onClose={() => setOpen(false)}
          onAdd={(a) => {
            onAdd(a);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/** True when the object can work here, with the energy the house has or brings along. */
function worksHere(item: CatalogItem, house: House): boolean {
  if (hasElectricity(house) || isFurniture(item.type) || burnsFuelOnly(item.type)) return true;
  return sourcesFor(item.type).some((s) => house.heatSources.some((h) => h.kind === s && h.kind !== "heat_pump"));
}

function AddObjectDialog({ house, roomName, onAdd, onClose }: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [own, setOwn] = useState<Appliance | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const items = CATALOG.filter((i) => roomName !== null || GARDEN_TYPES.includes(i.type));
  const add = (type: ApplianceType) => onAdd(newApplianceFor(house, type));

  return (
    <dialog
      ref={dialog}
      className="object-dialog"
      aria-label={`Add an object to ${roomName ?? "the garden"}`}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className="dialog-body">
        <header className="dialog-head">
          <h2>Add to {roomName ?? "the garden"}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>

        {own ? (
          <form
            className="own-object"
            onSubmit={(e) => {
              e.preventDefault();
              if (own.name.trim() !== "") onAdd(own);
            }}
          >
            <TextField label="What is it?" value={own.name} onChange={(name) => setOwn({ ...own, name })} />
            <NumberField label="Power" info="power" unit="W" value={own.powerW} min={0} step={10} onChange={(powerW) => setOwn({ ...own, powerW })} />
            <WhenField appliance={own} house={house} update={(patch) => setOwn({ ...own, ...patch })} />
            <HeatShareField appliance={own} house={house} update={(patch) => setOwn({ ...own, ...patch })} />
            <div className="dialog-actions">
              <button type="submit" className="button" disabled={own.name.trim() === ""}>
                Add
              </button>
              <button type="button" className="button secondary" onClick={() => setOwn(null)}>
                Back to the list
              </button>
            </div>
          </form>
        ) : (
          <>
            <button type="button" className="button" onClick={() => setOwn({ ...newAppliance("other"), name: "" })}>
              + My own object
            </button>
            {CATEGORIES.map((category) => {
              const list = items.filter((i) => i.category === category);
              if (list.length === 0) return null;
              return (
                <section key={category}>
                  <h3>{category}</h3>
                  <div className="object-list">
                    {list.map((i) => {
                      const works = worksHere(i, house);
                      return (
                        <button key={i.type} type="button" className="object-choice" disabled={!works} onClick={() => add(i.type)}>
                          <span>{i.label}</span>
                          {i.powerW > 0 && <span className="muted small">{works ? `${i.powerW} W` : "needs electricity"}</span>}
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </div>
    </dialog>
  );
}
