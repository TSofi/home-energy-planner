# Home Energy Planner

A web app for ordinary people: describe your real house (floors, rooms, appliances and
when they run) and see how much electricity it uses over a day and what it costs.

What it does today:

- **House editor**: floors, rooms (name, area, ceiling height), add / edit / delete.
- **Appliances** in rooms: name, type, power, standby power and a daily schedule of
  on-periods (e.g. boiler 06:00–07:30, or 22:00–02:00 across midnight). A preset library
  (kettle, boiler, fridge, air conditioner, electric stove, washing machine, TV, lights,
  floor heating, radiator, garage heater) fills in typical values that you then edit.
- **Heat model**: insulation level, outside walls and wanted temperature per room (can be
  copied to other rooms), outdoor and ground temperature for the house. Rooms exchange heat
  with each other, the outdoors and the ground. Radiators, garage heaters, floor heating and
  air conditioners with a thermostat use only what the room needs. See [Heat model](#heat-model).
- **"i" buttons** next to less common words, with a simple explanation.
- **Tariff**: one flat price per kWh, in EUR.
- **Simulation**: one day, minute by minute (1440 steps).
- **Results**: 24-hour load curve, kWh and cost per appliance and per room, daily and
  monthly (30-day) estimate, peak power, room temperatures over the day, and how fast each
  room cools down if all heating stops.
- **Persistence**: saved automatically in the browser; export / import as a JSON file.
- An **example house** with made-up data loads on first start.

Not built yet (planned): solar panels, home battery, automation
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
    climate.ts             outdoor temperature over the day
    heatSources.ts         how much heat each appliance type gives to its room
    thermalNetwork.ts      insulation values; the house as connected heat stores
    heat.ts                thermostats, settled day, cooling without heating
    simulate.ts            simulateDay(project) -> DayResult
    index.ts               public API of the engine
  domain/
    presets.ts             appliance preset library and type labels
    exampleHouse.ts        the example house loaded on first start
    factories.ts           newFloor(), newRoom(), newAppliance(), newProject()
    migrate.ts             converts data saved by older versions
    testData.ts            synthetic data for the admin panel
    problemText.ts         validation errors in plain words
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
    components/            input fields, ScheduleEditor, RoomHeatFields, InfoTip, AdminPanel,
                           HeatResults, LoadCurveChart and TemperatureChart (plain SVG)
    glossary.ts            texts of the "i" buttons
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
interface Project   { schemaVersion: 2; house: House; tariff: Tariff; climate: Climate }
interface Climate   { coldestC: number; warmestC: number; groundC: number }
interface House     { id: string; name: string; floors: Floor[] }
interface Floor     { id: string; name: string; level: number; rooms: Room[] }   // level 0 = ground floor
interface Room      { id: string; name: string; areaM2: number; ceilingHeightM: number;
                      insulation: "low" | "medium" | "high"; outsideWalls: number;  // 0-4
                      targetTempC: number; appliances: Appliance[] }
interface Appliance { id: string; name: string; type: ApplianceType; powerW: number; standbyW: number; schedule: TimeRange[];
                      thermostat?: boolean; acMode?: "cool" | "heat" }  // heating / cooling appliances only
interface TimeRange { start: string; end: string }   // "HH:MM"
interface Tariff    { pricePerKWh: number; currency: "EUR" }

type ApplianceType = "kettle" | "boiler" | "fridge" | "ac" | "stove"
                   | "washing_machine" | "tv" | "lighting" | "floor_heating"
                   | "heater" | "garage_heater" | "other";
```

Schedule rules:

- A range covers the minutes from `start` up to, but not including, `end`.
- If `end` is earlier than `start`, the range crosses midnight: `22:00–02:00` is 4 hours.
- `00:00–24:00` is the whole day; `24:00` is only valid as an end.
- A range with `start` equal to `end` is invalid (rejected on import, ignored by the engine).
- Overlapping ranges are merged, so no minute is counted twice.

Simulation rules:

- For each minute an appliance draws `powerW` if a range covers that minute, otherwise `standbyW`.
  With a thermostat it draws the share of `powerW` that the room needs in that minute.
- Energy (kWh) = sum over the 1440 minutes of watts × 1 minute ÷ 60 000.
- Room energy = sum of its appliances; house energy = sum of all rooms.
- Cost = kWh × price per kWh. Monthly estimate = daily cost × 30.
- Appliances that cycle on and off by themselves (fridge, washing machine) use an
  average power in the presets.

The result of `simulateDay(project)`:

```ts
interface DayResult {
  totalW: number[];          // 1440 values: the load curve
  outsideC: number[];        // 1440 values: outdoor temperature
  appliances: ApplianceResult[];  // id, name, type, roomId, floorId, onMinutes, kWh, cost, profileW[1440]
  rooms: RoomResult[];       // id, name, floorId, floorName, kWh, cost, heat (temperatures, heat needed)
  totalKWh: number; heatingKWh: number;
  peakW: number; peakMinute: number; worstCasePeakW: number;
  dailyCost: number; monthlyCost: number; daysPerMonth: number; currency: "EUR";
}
```

## Heat model

Each room stores heat and passes it to whatever is colder (`engine/thermalNetwork.ts`):

```
C · dT/dt = Σ G · (T_other − T) + heating
```

- **C**, heat stored: 165 kJ per degree and m² of floor (a medium-weight building).
- **G**, heat passed on per degree: outside walls (20 % window), roof where no room is above,
  ground where no room is below, fresh air, neighbouring rooms and the floors above / below.
- Insulation levels (W per m² and degree; fresh air in room volumes per hour):

  | Level  | Wall | Window | Roof | Ground | Fresh air |
  |--------|------|--------|------|--------|-----------|
  | low    | 1.4  | 2.8    | 1.0  | 0.8    | 1.0       |
  | medium | 0.55 | 1.6    | 0.35 | 0.45   | 0.6       |
  | high   | 0.25 | 1.1    | 0.18 | 0.25   | 0.4       |

  High insulation needs about 27 % of the heat that low insulation needs.
- **Cooling down**: without heating, one room follows
  `T(t) = T_out + (T_start − T_out) · e^(−t·G/C)`: fast at first, then slower and slower.
  `tests/engine/heat.test.ts` compares the minute-by-minute result with this exact curve.
- **Floor heating** warms the floor first (100 kJ per degree and m²), which then warms the room.
  With a thermostat the floor gets at most 9 °C warmer than the wanted room temperature.
- **Air conditioners** move 3 units of heat per unit of electricity, heating or cooling.
- **Other appliances** warm their room too: lights, TV and fridge with all their electricity,
  stove 80 %, kettle 50 %, washing machine 30 %, water boiler 10 %, "Other" not at all.
- **Thermostats** are calculated as running at partial power, the average of a real one
  switching on and off. `worstCasePeakW` is the peak if all of them are on together.
- The day is repeated until it starts and ends at the same temperatures, so the monthly
  estimate is not distorted by a starting temperature.

Simplifications: rooms are square and the app has no floor plan, so inside walls are shared
among all rooms of a floor. Sunshine, body heat and heating that is not electric are not included.

## Admin panel

For testing: fills the current house with synthetic temperatures, insulation and heaters, or
creates a random house, for winter, spring or summer. "Undo" brings back the previous house
(until the page is reloaded).

It is visible with `npm run dev`. In a built app add `?admin` to the address; `?admin=0` hides
it. This is not a login: anyone who knows the address can open it.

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

Data from older versions is converted when it is loaded or imported (`domain/migrate.ts`).
Saved data that was converted or could not be read is kept under
`home-energy-planner/project/backup`. An unfinished edit, such as a room without a name, is
not saved until it is corrected, so it cannot replace the last good save.

## Extending

The engine is the place for new models. `simulateDay` builds each consumer's 1440-minute
power series and adds them up with `sumSeries`. Planned features fit like this:

- **Solar panels**: a model that returns a production series (negative watts) added to the sum.
- **Home battery**: a model that runs after the load and solar, minute by minute, and
  returns its charge / discharge series and state of charge.
- **Automation rules / scenarios**: produce a changed `Project` and run `simulateDay` on each.

When the data model changes, raise `SCHEMA_VERSION` and add a step in
`domain/migrate.ts` so old saved houses and exported files still load.

## License

[MIT](LICENSE)
