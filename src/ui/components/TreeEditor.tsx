import { useMemo } from "react";
import { TREE_KINDS, roomSurfaces, sunDay, sunOnRoom, surroundingsOf, wallCompass, type Project, type Room, type Tree } from "../../engine";
import { allRooms } from "../../domain/heating";
import { treeSeenFrom, treeSide } from "../../domain/trees";
import { TREE_HEIGHT_RANGE, TREE_WIDTH_RANGE } from "../../domain/validate";
import { COMPASS_LABELS, MAKER_LABELS, SEASON_LABELS } from "../glossary";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "./fields";
import { Select } from "./Select";

interface Props {
  project: Project;
  room: Room;
  tree: Tree;
  onChange: (trees: Tree[]) => void;
  onDelete: () => void;
  dispatch: (action: ProjectAction) => void;
}

/** Share of the sun that the trees keep away from the windows of a room over the day, 0-1; null when there is no sun. */
export function sunKeptAway(project: Project, room: Room): number | null {
  const { house, climate } = project;
  const none = roomSurfaces(room).map(() => 0);
  const around = surroundingsOf(house, room.id, climate.season);
  const light = sunDay(climate);
  const sum = (r: Room, shadow: typeof house.shadow) => sunOnRoom(r, { ...around, shadow }, light, none, 0).openW.reduce((a, b) => a + b, 0);
  const free = house.shadow.map((s) => ({ ...s, when: "none" })) as typeof house.shadow;
  const open = sum({ ...room, trees: [], walls: room.walls.map(({ shadow: _, ...w }) => w) }, free);
  return open > 0 ? 1 - sum(room, house.shadow) / open : null;
}

/** Everything about one tree: its kind, its size, and which other rooms have it in front of them too. */
export function TreeEditor({ project, room, tree, onChange, onDelete, dispatch }: Props) {
  const { side, distanceM } = treeSide(room, tree);
  const update = (patch: Partial<Tree>) => onChange(room.trees.map((t) => (t.id === tree.id ? { ...t, ...patch } : t)));
  const kept = useMemo(() => sunKeptAway(project, room), [project, room]);
  const others = allRooms(project)
    .filter((r) => r.id !== room.id)
    .flatMap((r) => {
      const copy = treeSeenFrom(tree, room, r);
      return copy ? [{ room: r, copy, there: r.trees.some((t) => t.kind === copy.kind && Math.hypot(t.x - copy.x, t.y - copy.y) < 0.05) }] : [];
    });

  return (
    <div className="part-editor">
      <h3>Tree</h3>
      <Select label="Kind of tree" info="treeKind" value={tree.kind} options={TREE_KINDS} labels={MAKER_LABELS} onChange={(kind) => update({ kind })} />
      <div className="field-grid">
        <NumberField label="Height" unit="m" value={tree.heightM} {...TREE_HEIGHT_RANGE} step={0.5} decimals={1} onChange={(heightM) => update({ heightM })} />
        <NumberField label="Width" unit="m" value={tree.widthM} {...TREE_WIDTH_RANGE} step={0.5} decimals={1} onChange={(widthM) => update({ widthM })} />
      </div>
      <p className="muted small">
        {Math.max(0, distanceM).toFixed(1)} m from the {COMPASS_LABELS[wallCompass(project.house.topFaces, side)].toLowerCase()} wall. Drag the tree in the picture to move it.
      </p>
      {kept !== null && (
        <p>
          Over the whole day <b>{Math.round(kept * 100)}%</b> of the sun is kept away from the windows of this room ({SEASON_LABELS[project.climate.season].toLowerCase()}).{" "}
          {kept < 0.005 && "The shadow does not reach them."}
        </p>
      )}
      {others.length > 0 && (
        <>
          <p className="muted small">Does the same tree also stand in front of another room?</p>
          <div className="tree-rooms">
            {others.map((o) => (
              <button
                key={o.room.id}
                type="button"
                className="button secondary small-button"
                disabled={o.there}
                onClick={() => dispatch({ type: "updateRoom", roomId: o.room.id, patch: { trees: [...o.room.trees, o.copy] } })}
              >
                {o.there ? `✓ ${o.room.name}` : `+ ${o.room.name}`}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="editor-actions">
        <button type="button" className="button danger" onClick={onDelete}>
          Delete
        </button>
      </div>
    </div>
  );
}
