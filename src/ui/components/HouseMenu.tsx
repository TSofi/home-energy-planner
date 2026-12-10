import { exampleProject } from "../../domain/exampleHouse";
import { newProject } from "../../domain/factories";
import { glampingSite } from "../../domain/testData";
import type { Project } from "../../engine";
import type { Houses } from "../state/useHouses";
import { Menu } from "./Menu";

interface Props {
  state: Houses;
  /** Shows a message to the user. */
  onMessage: (text: string, kind?: "info" | "error") => void;
  /** Called when another house is shown. */
  onSwitch: () => void;
}

/** The name of the open house; opens the list of all houses in this browser. */
export function HouseMenu({ state, onMessage, onSwitch }: Props) {
  const { project, houses, saveError } = state;
  const { id, name } = project.house;

  /** The last good save stays, but the unfinished change would be lost. */
  const canLeave = () => !saveError || window.confirm(`${saveError} If you leave "${name}" now, these last changes are lost. Leave anyway?`);

  const add = (next: Project) => {
    if (!canLeave()) return;
    state.addHouse(next);
    onSwitch();
    onMessage(`This is a new house. "${name}" stays saved; click the house name to go back to it.`);
  };
  const open = async (houseId: string, houseName: string) => {
    if (houseId === id || !canLeave()) return;
    if (await state.openHouse(houseId)) onSwitch();
    else onMessage(`"${houseName}" could not be opened. It was left as it is.`, "error");
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${name}" for good? This cannot be undone.`)) return;
    await state.removeHouse(id);
    onSwitch();
  };

  return (
    <Menu
      align="left"
      className="house-button"
      label={
        <>
          {name || "House without a name"} <span aria-hidden>▾</span>
        </>
      }
    >
      <span className="menu-title">My houses</span>
      {houses.map((h) => (
        <button key={h.id} type="button" aria-current={h.id === id} onClick={() => void open(h.id, h.name)}>
          {h.id === id ? "✓ " : ""}
          {(h.id === id ? name : h.name) || "House without a name"}
        </button>
      ))}
      <span className="menu-title">Add a house</span>
      <button type="button" onClick={() => add(newProject())}>
        + Empty house
      </button>
      <button type="button" onClick={() => add({ ...project, house: { ...project.house, name: `Copy of ${name}` } })}>
        + Copy of this house
      </button>
      <button type="button" onClick={() => add(exampleProject())}>
        + Example house
      </button>
      <button type="button" onClick={() => add(glampingSite())}>
        + Example: glamping without electricity
      </button>
      <span className="menu-title" />
      <button type="button" className="danger-text" onClick={() => void remove()}>
        Delete this house
      </button>
    </Menu>
  );
}
