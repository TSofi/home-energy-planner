import { useState } from "react";
import type { Project } from "../../engine";
import type { PoolPlace } from "../../domain/pools";
import type { ProjectAction } from "../state/projectReducer";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
  onOpenRoom: (roomId: string) => void;
}

/** Pools wherever they are: outside, in a room, or in a new pool room. */
export function PoolCard({ project, dispatch, onOpenRoom }: Props) {
  const { floors, garden } = project.house;
  const [asking, setAsking] = useState(false);
  const rooms = floors.flatMap((f) => f.rooms.map((room) => ({ room, floor: f })));
  const indoor = rooms.flatMap(({ room, floor }) => room.appliances.filter((a) => a.type === "pool").map((pool) => ({ pool, room, floor })));
  const outdoor = garden.filter((a) => a.type === "pool").length;

  const labels: Record<string, string> = {
    garden: "Outside the house",
    basement: "In the basement, in a new pool room",
    ground: "On the ground floor, in a new pool room",
    ...Object.fromEntries(rooms.map(({ room, floor }) => [`room:${room.id}`, `In ${room.name} (${floor.name})`])),
  };
  const [chosen, setChosen] = useState("garden");
  const key = labels[chosen] ? chosen : "garden";

  const add = () => {
    const place = (key.startsWith("room:") ? { roomId: key.slice(5) } : key) as PoolPlace;
    dispatch({ type: "addPool", place });
    setAsking(false);
  };

  return (
    <section className="card">
      <h2>
        Swimming pool <InfoTip term="pool" />
      </h2>
      {indoor.map(({ pool, room, floor }) => (
        <p key={pool.id} className="pool-line">
          <span>
            <b>{pool.name}</b> in {room.name} ({floor.name})
          </span>
          <button type="button" className="button secondary small-button" onClick={() => onOpenRoom(room.id)}>
            Open room view
          </button>
        </p>
      ))}
      {outdoor > 0 && <p>{outdoor === 1 ? "One pool" : `${outdoor} pools`} outside the house, see below.</p>}
      {asking ? (
        <div className="pool-question">
          <Select label="Where is the pool?" value={key} options={Object.keys(labels)} labels={labels} onChange={setChosen} />
          <button type="button" className="button" onClick={add}>
            Add
          </button>
          <button type="button" className="button secondary" onClick={() => setAsking(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="button secondary" onClick={() => setAsking(true)}>
          + Add pool
        </button>
      )}
    </section>
  );
}
