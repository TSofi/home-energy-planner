# Home Energy Planner

A web app for ordinary people: describe your real house (floors, rooms, appliances and
when they run) and see how much electricity it uses over a day and what it costs.

What it does today:

- **House editor**: floors, rooms (name, area, ceiling height), add / edit / delete.
- **Appliances** in rooms: name, type, power, standby power and a daily schedule of
  on-periods (e.g. boiler 06:00–07:30, or 22:00–02:00 across midnight). A preset library
  (kettle, boiler, fridge, air conditioner, electric stove, washing machine, TV, lights,
  floor heating) fills in typical values that you then edit.
- **Tariff**: one flat price per kWh, in EUR.
- **Simulation**: one day, minute by minute (1440 steps).
- **Results**: 24-hour load curve, kWh and cost per appliance and per room, daily and
  monthly (30-day) estimate, peak power.
- **Persistence**: saved automatically in the browser; export / import as a JSON file.
- An **example house** with made-up data loads on first start.

Not built yet (planned): solar panels, home battery, room heat model, automation
rules, scenario comparison. See [Extending](#extending) for where they fit.

## Requirements

- Node.js 22 (works on Node 20 too) and npm.
- No internet at runtime, no Docker, no external APIs or CDNs. Everything runs in the browser.

## Install, run, test

```bash
npm install        # install dependencies
npm run dev        # start the app at http://localhost:5173
npm test           # run the unit tests once (Vitest)
npm run test:watch # tests in watch mode
npm run typecheck  # TypeScript check
npm run build      # production build into dist/
npm run preview    # serve the production build
```

The built app in `dist/` is static files: it can be served by any web server.

## Folder structure

```
src/
  engine/                  pure TypeScript: no React, no DOM, no storage
    types.ts               the data model and the result types
    time.ts                "HH:MM" parsing, schedules -> 1440-minute on/off mask
    cost.ts                kWh -> money, daily -> monthly
    simulate.ts            simulateDay(project) -> DayResult
    index.ts               public API of the engine
  domain/
    presets.ts             appliance preset library and type labels
    exampleHouse.ts        the example house loaded on first start
    factories.ts           newFloor(), newRoom(), newAppliance(), newProject()
    validate.ts            checks unknown data (imports, saved data) is a valid Project
    ids.ts                 id generation
  storage/
    HouseRepository.ts     interface: load / save / clear (async)
    localStorageRepository.ts  the browser implementation
    jsonTransfer.ts        JSON export / import
  ui/
    App.tsx                header, tabs, import / export
    state/projectReducer.ts  every edit as a typed action, pure and immutable
    state/useProject.ts    loads on start, saves after every change
    pages/                 HouseEditorPage, TariffPage, ResultsPage
    components/            input fields, ScheduleEditor, LoadCurveChart (plain SVG)
    format.ts              number / money formatting
    styles.css
  main.tsx                 entry point; chooses the repository
tests/
  engine/                  simulation engine tests
  domain/                  presets, example house, validation, JSON and storage
  ui/                      reducer tests
```

Dependencies are kept small: `react` and `react-dom` at runtime; `vite`,
`@vitejs/plugin-react`, `typescript` and `vitest` for development. The chart is
hand-written SVG, so there is no chart library.

## Data model

A project is a plain JSON object. This is exactly what is saved and exported.

```ts
interface Project   { schemaVersion: 1; house: House; tariff: Tariff }
interface House     { id: string; name: string; floors: Floor[] }
interface Floor     { id: string; name: string; level: number; rooms: Room[] }   // level 0 = ground floor
interface Room      { id: string; name: string; areaM2: number; ceilingHeightM: number; appliances: Appliance[] }
interface Appliance { id: string; name: string; type: ApplianceType; powerW: number; standbyW: number; schedule: TimeRange[] }
interface TimeRange { start: string; end: string }   // "HH:MM"
interface Tariff    { pricePerKWh: number; currency: "EUR" }

type ApplianceType = "kettle" | "boiler" | "fridge" | "ac" | "stove"
                   | "washing_machine" | "tv" | "lighting" | "floor_heating" | "other";
```

Schedule rules:

- A range covers the minutes from `start` up to, but not including, `end`.
- If `end` is earlier than `start`, the range crosses midnight: `22:00–02:00` is 4 hours.
- `00:00–24:00` is the whole day; `24:00` is only valid as an end.
- A range with `start` equal to `end` is invalid (rejected on import, ignored by the engine).
- Overlapping ranges are merged, so no minute is counted twice.

Simulation rules:

- For each minute an appliance draws `powerW` if a range covers that minute, otherwise `standbyW`.
- Energy (kWh) = sum over the 1440 minutes of watts × 1 minute ÷ 60 000.
- Room energy = sum of its appliances; house energy = sum of all rooms.
- Cost = kWh × price per kWh. Monthly estimate = daily cost × 30.
- Appliances that cycle on and off by themselves (fridge, washing machine) use an
  average power in the presets.

The result of `simulateDay(project)`:

```ts
interface DayResult {
  totalW: number[];          // 1440 values: the load curve
  appliances: ApplianceResult[];  // id, name, type, roomId, floorId, onMinutes, kWh, cost, profileW[1440]
  rooms: RoomResult[];       // id, name, floorId, floorName, kWh, cost
  totalKWh: number; peakW: number; peakMinute: number;
  dailyCost: number; monthlyCost: number; daysPerMonth: number; currency: "EUR";
}
```

## Persistence: why localStorage

The project is saved in the browser's `localStorage`, not in SQLite behind a Node server:

- **Installs anywhere.** SQLite from Node needs either a native module (`better-sqlite3`
  downloads prebuilt binaries or needs C++ build tools — fragile behind a basic npm mirror)
  or Node's built-in `node:sqlite`, which only exists from Node 22.5. localStorage needs nothing.
- **One house is small.** A project is a few kilobytes of JSON.
- **Easy to replace.** The UI only uses the `HouseRepository` interface (async on purpose).
  A server or SQLite backend is one new class implementing it, chosen in `src/main.tsx`.

Limits: data lives in one browser on one computer. Use **Export JSON** to back it up or
move it, and **Import JSON** to load it (the file is validated first).

## Extending

The engine is the place for new models. `simulateDay` builds each consumer's 1440-minute
power series and adds them up with `sumSeries`. Planned features fit like this:

- **Solar panels**: a model that returns a production series (negative watts) added to the sum.
- **Home battery**: a model that runs after the load and solar, minute by minute, and
  returns its charge / discharge series and state of charge.
- **Room heat model**: uses the room's `areaM2` and `ceilingHeightM` (already in the data
  model) to turn heating appliances' power into temperatures.
- **Automation rules / scenarios**: produce a changed `Project` and run `simulateDay` on each.

When the data model changes, raise `SCHEMA_VERSION` and add a migration in
`domain/validate.ts` (or a new `domain/migrate.ts`) so old exported files still load.

## License

[MIT](LICENSE)
