import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import { problemText } from "../../src/domain/problemText";
import { InvalidProjectError } from "../../src/storage/HouseRepository";
import { BACKUP_SUFFIX, INDEX_KEY, SINGLE_HOUSE_KEY, createLocalStorageRepository, houseKey } from "../../src/storage/localStorageRepository";
import { freeName } from "../../src/ui/state/useHouses";
import v1 from "../fixtures/project-v1.json";
import v5 from "../fixtures/project-v5.json";

function storageWith(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
const house = (id: string, name = id): Project => ({ ...exampleProject(), house: { ...exampleProject().house, id, name } });

beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("several houses in one browser", () => {
  it("keeps them next to each other and remembers which one is open", async () => {
    const storage = storageWith();
    const repo = createLocalStorageRepository(storage);
    expect(await repo.list()).toEqual({ houses: [], currentId: null });
    await repo.save(house("a", "Home"));
    await repo.save(house("b", "Cabin"));
    expect(await repo.list()).toEqual({ houses: [{ id: "a", name: "Home" }, { id: "b", name: "Cabin" }], currentId: "b" });
    expect(await repo.load("a")).toEqual(house("a", "Home"));
    await repo.open("a");
    // A new start of the app finds everything again.
    expect(await createLocalStorageRepository(storage).list()).toMatchObject({ currentId: "a" });
  });

  it("changing one house does not touch the others", async () => {
    const repo = createLocalStorageRepository(storageWith());
    await repo.save(house("a", "Home"));
    await repo.save(house("b", "Cabin"));
    await repo.save(house("b", "Lake cabin"));
    expect(await repo.load("a")).toEqual(house("a", "Home"));
    expect((await repo.list()).houses.map((h) => h.name)).toEqual(["Home", "Lake cabin"]);
  });

  it("deleting one opens another, and leaves nothing of it behind", async () => {
    const storage = storageWith();
    const repo = createLocalStorageRepository(storage);
    await repo.save(house("a"));
    await repo.save(house("b"));
    await repo.remove("b");
    expect(await repo.list()).toEqual({ houses: [{ id: "a", name: "a" }], currentId: "a" });
    expect(await repo.load("b")).toBeNull();
    expect([...storage.data.keys()].some((k) => k.includes("/b"))).toBe(false);
    await repo.remove("a");
    expect(await repo.list()).toEqual({ houses: [], currentId: null });
  });

  it("gives a new house a name that is not taken", () => {
    const list = [{ id: "1", name: "My house" }, { id: "2", name: "My house (2)" }];
    expect(freeName("My house", list)).toBe("My house (3)");
    expect(freeName("Cabin", list)).toBe("Cabin");
  });
});

describe("the single house of earlier versions", () => {
  it.each([["version 1", v1], ["version 5", v5]])("%s becomes the first house in the list; the old entry stays as it was", async (_, old) => {
    const raw = JSON.stringify(old);
    const storage = storageWith({ [SINGLE_HOUSE_KEY]: raw });
    const repo = createLocalStorageRepository(storage);
    const { houses, currentId } = await repo.list();
    expect(houses).toEqual([{ id: old.house.id, name: old.house.name }]);
    expect((await repo.load(currentId!))!.house.floors.length).toBe(old.house.floors.length);
    expect(storage.data.get(SINGLE_HOUSE_KEY)).toBe(raw);
    // It is taken over only once: deleting it later does not bring it back.
    await repo.remove(currentId!);
    expect((await repo.list()).houses).toEqual([]);
  });

  it("an unreadable old house is left alone", async () => {
    const storage = storageWith({ [SINGLE_HOUSE_KEY]: "{broken" });
    expect((await createLocalStorageRepository(storage).list()).houses).toEqual([]);
    expect(storage.data.get(SINGLE_HOUSE_KEY)).toBe("{broken");
  });
});

describe("a saved house is never lost", () => {
  it("an unfinished edit does not replace the last good save", async () => {
    const repo = createLocalStorageRepository(storageWith());
    const good = house("a");
    await repo.save(good);
    const unfinished = structuredClone(good);
    unfinished.house.floors[0].rooms[0].name = "";
    const error = await repo.save(unfinished).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidProjectError);
    expect(await repo.load("a")).toEqual(good);
    expect(problemText(unfinished, (error as InvalidProjectError).errors[0])).toBe(
      "Ground floor › room without a name: the name must be a non-empty text",
    );
  });

  it("a house of an older version is converted and its original kept", async () => {
    const raw = JSON.stringify(v5);
    const id = v5.house.id;
    const storage = storageWith({ [houseKey(id)]: raw, [INDEX_KEY]: JSON.stringify({ currentId: id, houses: [{ id, name: v5.house.name }] }) });
    const repo = createLocalStorageRepository(storage);
    await repo.save((await repo.load(id))!);
    expect(storage.data.get(houseKey(id) + BACKUP_SUFFIX)).toBe(raw);
    expect((await repo.load(id))!.schemaVersion).toBe(6);
  });

  it("one unreadable house does not stop the others, and is not changed", async () => {
    const storage = storageWith();
    const repo = createLocalStorageRepository(storage);
    await repo.save(house("a"));
    await repo.save(house("b"));
    storage.data.set(houseKey("b"), "{broken");
    expect(await repo.load("b")).toBeNull();
    expect(await repo.load("a")).toEqual(house("a"));
    expect(storage.data.get(houseKey("b"))).toBe("{broken");
  });
});
