import { describe, expect, it } from "vitest";
import { groundLevelM, pastTrees, simulateDay, sunDirection, sunPosition, sunThrough, type House, type Project, type Room, type ShadowMaker, type Shadow, type Tree } from "../../src/engine";
import { newWindow } from "../../src/domain/defaults";
import { newProject, newRoom } from "../../src/domain/factories";
import { inSeason, plainPlan, usualClimate } from "../../src/domain/seasons";
import { newTree, treePlace, treeSeenFrom, treeSide, treesAfterResize } from "../../src/domain/trees";
import { validateProject } from "../../src/domain/validate";
import { sunKeptAway } from "../../src/ui/components/TreeEditor";
import { projectReducer } from "../../src/ui/state/projectReducer";

/** A room of 4 × 3 m with one window in the wall `side`: 0 north, 1 east, 2 south, 3 west. */
function withWindow(side: number, season: "winter" | "spring" | "summer", shadow?: House["shadow"], trees: Tree[] = []): Project {
  const room: Room = {
    ...newRoom("Room"),
    walls: [0, 1, 2, 3].map((i) => ({ outside: true, doors: [], windows: i === side ? [newWindow({ fromLeftCm: 50 })] : [] })),
    trees,
  };
  const p = newProject();
  p.house.floors[0].rooms = [room];
  if (shadow) p.house.shadow = shadow;
  return inSeason({ ...p, climate: usualClimate(season) }, season, plainPlan(usualClimate(season)));
}
const sides = (list: Shadow[], by: ShadowMaker = "leafy") => list.map((when) => ({ when, by })) as House["shadow"];
const sun = (p: Project, from = 0, to = 1440) => simulateDay(p).rooms[0].heat.gains.sunW.slice(from, to).reduce((a, b) => a + b, 0) / 60_000;
const EAST = sides(["none", "most", "none", "none"]);

describe("shadow on a whole side of the house", () => {
  it("keeps much of the sun out on this side only", () => {
    expect(sun(withWindow(1, "summer", EAST))).toBeLessThan(0.65 * sun(withWindow(1, "summer")));
    // The window looks south; only a little less comes through the warm east wall.
    const south = sun(withWindow(2, "summer", EAST)) / sun(withWindow(2, "summer"));
    expect(south).toBeGreaterThan(0.93);
    expect(south).toBeLessThan(1);
  });

  it("keeps the room cooler in summer", () => {
    const max = (p: Project) => simulateDay(p).rooms[0].heat.maxC;
    expect(max(withWindow(1, "summer", EAST))).toBeLessThan(max(withWindow(1, "summer")) - 0.5);
  });

  it("in the morning hides only the morning sun", () => {
    const morning = withWindow(2, "winter", sides(["none", "none", "morning", "none"]));
    const free = withWindow(2, "winter");
    expect(sun(morning, 0, 11 * 60)).toBeLessThan(0.8 * sun(free, 0, 11 * 60));
    expect(sun(morning, 13 * 60)).toBeCloseTo(sun(free, 13 * 60), 6);
  });

  it("depends on what stands there and on the season", () => {
    const south = (by: ShadowMaker, season: "winter" | "summer") => sun(withWindow(2, season, sides(["none", "none", "most", "none"], by)));
    const winter = (["building", "evergreen", "leafy", "light"] as const).map((by) => south(by, "winter"));
    expect([...winter].sort((a, b) => a - b)).toEqual(winter);
    expect(new Set(winter).size).toBe(4);
    expect(winter[3]).toBeLessThan(sun(withWindow(2, "winter")));
    expect(south("leafy", "summer")).toBeCloseTo(south("evergreen", "summer"), 9);
    expect(sunThrough("leafy", "spring")).toBeCloseTo(0.4, 9);
    expect(sunThrough("building", "winter")).toBe(0);
  });

  it("one wall can differ from its side of the house", () => {
    const p = withWindow(1, "summer", EAST);
    const free = structuredClone(p);
    free.house.floors[0].rooms[0].walls[1].shadow = { when: "none", by: "leafy" };
    expect(sun(free)).toBeCloseTo(sun(withWindow(1, "summer")), 9);
    expect(validateProject(free).ok).toBe(true);
    const wrong = structuredClone(p);
    wrong.house.shadow[1].when = "fog" as Shadow;
    expect(validateProject(wrong).ok).toBe(false);
  });
});

describe("a single tree", () => {
  const tree = (patch: Partial<Tree> = {}): Tree => ({ id: "tree", kind: "evergreen", x: 2, y: 6, heightM: 8, widthM: 4, ...patch });

  it("hides the sun exactly when it stands between the sun and the window", () => {
    const point: [number, number, number][] = [[2, 3, 1.5]]; // in the south wall, which looks down on the plan
    const at = (minute: number, t: Tree) => pastTrees(point, [t], 0, sunDirection(sunPosition("winter", minute), 0), "winter");
    // In winter the sun is low in the south at noon (15° high): the tree 3 m away covers it.
    expect(at(12 * 60 + 10, tree())).toBeCloseTo(0.2, 9);
    // At 9 the sun comes from the south-east, past the tree.
    expect(at(9 * 60, tree())).toBe(1);
    // A tree behind the house hides nothing.
    expect(at(12 * 60 + 10, tree({ y: -3 }))).toBe(1);
    // A low bush is under the way of the light.
    expect(at(12 * 60 + 10, tree({ heightM: 1, widthM: 1 }))).toBe(1);
    // The sun passes over a tree that is far away.
    expect(at(12 * 60 + 10, tree({ y: 60 }))).toBe(1);
    // Under the crown of a high tree the low sun shines through beside the trunk.
    expect(at(12 * 60 + 10, tree({ kind: "leafy", heightM: 14 }))).toBe(1);
  });

  it("takes sun from the room, more when it is nearer, and not when it stands on another side", () => {
    const free = sun(withWindow(2, "winter"));
    const near = sun(withWindow(2, "winter", undefined, [tree()]));
    const far = sun(withWindow(2, "winter", undefined, [tree({ y: 15 })]));
    expect(near).toBeLessThan(0.85 * free);
    expect(far).toBeGreaterThan(near);
    expect(sun(withWindow(2, "winter", undefined, [tree({ y: -4 })]))).toBeCloseTo(free, 9);
  });

  it("does not count twice together with the shadow of the whole side", () => {
    const shaded = sides(["none", "none", "most", "none"], "evergreen");
    // Only the walls beside it get a bit less.
    expect(sun(withWindow(2, "winter", shaded, [tree()])) / sun(withWindow(2, "winter", shaded))).toBeGreaterThan(0.98);
  });

  it("of 5 m shades the ground floor, but not the second floor", () => {
    const p = withWindow(2, "winter", undefined, [tree({ heightM: 5 })]);
    const high = structuredClone(p);
    high.house.floors[0].level = 2;
    expect(groundLevelM(high.house, high.house.floors[0].rooms[0].id)).toBeCloseTo(-5.6, 9);
    expect(sunKeptAway(p, p.house.floors[0].rooms[0])!).toBeGreaterThan(0.1);
    expect(sunKeptAway(high, high.house.floors[0].rooms[0])!).toBeCloseTo(0, 9);
  });

  it("starts in front of a window and cannot stand inside the room", () => {
    const room = withWindow(2, "winter").house.floors[0].rooms[0];
    const first = newTree(room, "N", null)!;
    expect(treeSide(room, first)).toEqual({ side: 2, distanceM: 3 });
    expect(treeSide(room, newTree(room, "N", 3)!).side).toBe(3);
    const second = newTree({ ...room, trees: [first] }, "N", null)!;
    expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeGreaterThan(2);
    expect(treePlace(room, 2, 1)).toBeNull();
    expect(treePlace(room, 2, 3.2)).toBeNull();
    expect(treePlace(room, 2, 5)).toEqual([2, 5]);
    expect(newTree({ ...room, walls: room.walls.map((w) => ({ ...w, outside: false })) }, "N", null)).toBeNull();
  });

  it("keeps its distance when the room grows", () => {
    const p = withWindow(1, "winter", undefined, [tree({ x: 7, y: 1 }), tree({ id: "left", x: -3, y: 1 })]);
    const room = p.house.floors[0].rooms[0];
    const next = projectReducer(p, { type: "updateRoom", roomId: room.id, patch: { lengthM: 6 } }).house.floors[0].rooms[0];
    expect(next.trees.map((t) => t.x)).toEqual([9, -3]);
    expect(treesAfterResize(room, room)).toEqual(room.trees);
  });

  it("can be put in front of another room on the same side", () => {
    const room = withWindow(2, "winter").house.floors[0].rooms[0];
    const big = { ...room, lengthM: 8, widthM: 5 };
    const copy = treeSeenFrom(tree(), room, big)!;
    expect(treeSide(big, copy)).toEqual({ side: 2, distanceM: 3 });
    expect(copy.x).toBeCloseTo(4, 9);
    expect(copy.id).not.toBe("tree");
    expect(treeSeenFrom(tree(), room, { ...big, walls: big.walls.map((w, i) => ({ ...w, outside: i !== 2 })) })).toBeNull();
  });
});
