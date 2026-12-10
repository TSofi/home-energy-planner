# Home Energy Planner

A web app for ordinary people: describe your real house (floors, rooms, appliances and
when they run) and see how much electricity it uses over a day and what it costs.

What it does today:

- **House editor**: floors and rooms; add a floor with rooms, one big room on a whole floor, one
  big room under the roof, or a basement. A garden for things outside, such as a swimming pool.
- **Room view**: every room in 3D: rectangular, L-shaped, oval, or under a sloped roof. Drag
  windows, doors, walls, the ceiling and all objects directly in the picture or type the sizes,
  say which way a wall faces, play the day, and see where the heat comes from and where it goes.
  Changes can be undone.
- **Trees and other houses** around: single trees are put outside a room and dragged to their place, with
  kind, height and width; the app calculates when their shadow falls on the windows. For many trees or a
  building, a whole side of the house can be in shadow.
- **Objects** in rooms: heaters, kitchen, bathroom, electronics, furniture, pools and own objects,
  each with typical values to edit; lamps by the number of light bulbs. Used at clock times or "so many times a day".
- **Energy**: electricity from the grid, solar panels with a battery, gas, bottled gas, oil,
  pellets, wood, district heating, heat pump. Every heater can run on a
  different one, also on solar panels only. A house can have no electricity at all (tents).
- **Seasons**: buttons for winter, spring / autumn and summer on every page. The first time, the app asks
  before it changes anything: heating and stoves on or off, open windows, air conditioners, outdoor
  pool. Every season keeps its own weather and choices; "Your house in every season" compares them.
- **Heat model**: insulation level and wanted temperature per room (can be copied to other
  rooms), walls, windows, doors and people; weather and ground temperature. Rooms exchange heat
  with each other, the outdoors and the ground. Heaters with a thermostat use only what the room
  needs. Sunshine and body heat can be switched on and off. See [Heat model](#heat-model).
- **"i" buttons** next to less common words, with a simple explanation.
- **Tariff**: all prices in one place, in EUR: electricity (one flat price per kWh), sold solar power and
  every fuel, with what 1 kWh of heat costs with each of them, and how much solar power is left over per
  day and month in every season.
- **Simulation**: one day, minute by minute (1440 steps).
- **Solar panels** in several places: a short questionnaire asks where there is space (roof sides, garage,
  garden, wall), which way the roof looks, how much space, and when trees or houses throw shadow on it, then spreads the panels over the
  best places.
- **Advice**: judges comfort, heat loss and costs, names the reason when a room is too hot, and lists
  improvements with how it is now. Every idea is simulated in
  a copy of the house, so its saving is calculated; "Try it" puts it into the house and can be undone.
- **Results**: 24-hour load curve, kWh and cost per appliance and per room, daily and
  monthly (30-day) estimate, peak power, room temperatures over the day, and how fast each
  room cools down if all heating stops.
- **Several houses** are saved automatically in the browser, next to each other: click the house name
  to switch, add, copy or delete. A house can also be saved as a JSON file and opened again.
- An **example house** with made-up data loads on first start; a glamping site without electricity
  can be added as another house.

Not built yet (planned): different months and regions, automation rules, scenario comparison. See [Extending](#extending) for where they fit.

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
    sun.ts                 position of the sun, sunlight on walls and through windows
    geometry.ts            shapes of rooms, walls, roof sides, windows and doors
    usage.ts               when an object runs: clock times or "times a day"
    pool.ts                heat of a swimming pool
    season.ts              the house as it is used in the shown season
    stove.ts               heat of a wood stove from kilos of wood; days with and without a fire
    applianceHeat.ts       how much heat appliances and people give to a room
    fuels.ts               units, energy and cost of heat sources
    thermalNetwork.ts      insulation values; the house as connected heat stores
    heat.ts                one day of the house: thermostats, pools, solar power, battery; cooling
                           without heating; heat balance of a room
    simulate.ts            simulateDay(project) -> DayResult
    index.ts               public API of the engine
  domain/
    advice.ts              judgement of a house and improvements that are tried out
    comfort.ts             whether a room is comfortable, and why not
    pools.ts               puts a pool outside, into a room or into a new pool room
    simulateHouse.ts       the simulation as the app uses it, with the places of objects
    placement.ts           where objects stand in a room
    placeEffects.ts        what the place of a radiator or fridge changes
    seasons.ts             usual weather and suggested choices per season; changing the season
    seasonCompare.ts       the same house in all seasons
    trees.ts               where trees can stand, and the same tree seen from another room
    solarPlaces.ts         how good a place for solar panels is; spreads panels over places
    labels.ts              names of choices shown to the user
    catalog.ts             all objects that can be added, with typical values and sizes
    exampleHouse.ts        the example house loaded on first start
    factories.ts           newFloor(), newRoom(), newAppliance(), newProject()
    defaults.ts            starting values for weather, windows and heat sources
    heating.ts             finds rooms without heating, sizes radiators
    migrate.ts             converts data saved by older versions
    testData.ts            synthetic data for the admin panel
    problemText.ts         validation errors in plain words
    validate.ts            checks unknown data (imports, saved data) is a valid Project
    ids.ts                 id generation
  storage/
    HouseRepository.ts     interface: list / load / save / open / remove (async)
    localStorageRepository.ts  the browser implementation
    jsonTransfer.ts        JSON export / import
  ui/
    App.tsx                header, tabs, import / export
    state/projectReducer.ts  every edit as a typed action, pure and immutable
    state/useHouses.ts     the open house and the list of houses; saves after every change
    simulation/            calculates in a background worker, so the page never freezes
    pages/                 HouseEditorPage, RoomPage, TariffPage, ResultsPage
    room3d.ts              geometry of the 3D view: projection, dragging, sunlit spots
    openings.ts            free places for new windows and doors
    components/            input fields, ScheduleEditor, RoomScene (3D view), ObjectFields,
                           AddObjectDialog, TimesField, EnergyCard, SolarQuestions,
                           RoofChoice, ShadowQuestions, TreeEditor, SolarBalance, WeatherCard, SeasonBar,
                           SeasonCompare, PoolCard, AdvicePanel, InfoTip, AdminPanel, HeatResults,
                           LoadCurveChart and TemperatureChart (plain SVG)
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
interface Project   { schemaVersion: 9; house: House; tariff: Tariff; climate: Climate;  // of the shown season
                      options: ModelOptions; seasons: Partial<Record<Season, SeasonPlan>> }
interface SeasonPlan { climate: Climate; heating: boolean; stoves: boolean; ac: "asSet" | "heat" | "cool" | "off";
                      coolToC: number; airing: boolean; outdoorPool: boolean }  // airing = windows are opened
interface ModelOptions { sun: boolean; people: boolean }          // counted in the rooms or not
interface Climate   { coldestC: number; warmestC: number; warmFrom: string; warmTo: string;  // "HH:MM"
                      sunshineHours: number; season: "winter" | "spring" | "summer"; groundC: number }
interface House     { id: string; name: string; topFaces: Compass; shadow: WallShadow[];  // top, right, bottom, left
                      electricity: ElectricitySupply;
                      heatSources: HeatSource[]; smartHeating: { setbackC: number } | null;
                      floors: Floor[]; garden: Appliance[] }
type Shadow         = "none" | "morning" | "afternoon" | "most"
type TreeKind       = "leafy" | "light" | "evergreen"
interface WallShadow { when: Shadow; by: TreeKind | "building" }
interface Tree      { id: string; kind: TreeKind; x: number; y: number;    // on the plan of the room, outside it
                      heightM: number; widthM: number }
interface ElectricitySupply { grid: boolean; solar: SolarPanels | null }
interface SolarPanels { groups: PanelGroup[]; batteryKWh: number; sellPrice: number | null }  // null = not sold
interface PanelGroup { id: string; place: "roof" | "flat" | "garage" | "garden" | "wall" | "other"; name: string;
                      peakKW: number; faces: Compass; tiltDeg: number;   // 0 kW = a place without panels
                      shadow: Shadow; areaM2: number | null }
interface HeatSource { kind: HeatSourceKind; pricePerUnit: number; unit: string; efficiency: number }
interface Floor     { id: string; name: string; level: number; rooms: Room[] }   // level 0 = ground floor
interface Room      { id: string; name: string; shape: RoomShape; lengthM: number; widthM: number;
                      ceilingHeightM: number; roof: { lowWallM: number } | null;  // sloped roof
                      insulation: "none" | "low" | "medium" | "high"; walls: Wall[];  // clockwise from the top of the plan
                      people: People; targetTempC: number; appliances: Appliance[]; trees: Tree[] }
type RoomShape      = { kind: "rect" } | { kind: "oval" }
                    | { kind: "L"; corner: 0 | 1 | 2 | 3; cutLengthM: number; cutWidthM: number }
interface Wall      { outside: boolean; windows: RoomWindow[]; doors: Door[];
                      shadow?: WallShadow }                            // only when it differs from its side of the house
interface RoomWindow { id: string; widthCm: number; heightCm: number; fromLeftCm: number; sillCm: number;  // seen from inside
                      glass: "single" | "double_old" | "double" | "triple"; shade: "none" | "inside" | "outside" }
interface Door      { id: string; kind: "inside" | "front" | "front_old" | "garage" | "garage_insulated";
                      widthCm: number; heightCm: number; fromLeftCm: number;
                      leadsTo?: string; open?: boolean }               // inside doors: room behind it, usually open
interface People    { adults: number; children: number; schedule: TimeRange[] }
interface Appliance { id: string; name: string; type: ApplianceType; powerW: number; standbyW: number; schedule: TimeRange[];
                      use?: { times: number; minutes: number };        // instead of the schedule
                      thermostat?: boolean; acMode?: "cool" | "heat";  // heating / cooling only
                      source?: HeatSourceKind | "solar";               // absent = electricity of the house
                      bulbs?: number;                                  // lamps: how many share powerW
                      heatShare?: number;                              // own objects: share that warms the room
                      place?: { x: number; y: number; turnDeg: number };
                      pool?: Pool; fire?: Fire }                       // pool / wood stove only
interface Fire      { start: string; hours: number; woodKg: number; daysPerWeek: number }
interface Pool      { lengthM: number; widthM: number; depthM: number; waterC: number; cover: boolean;
                      swimming: TimeRange[]; pumpW: number }
interface TimeRange { start: string; end: string }   // "HH:MM"
interface Tariff    { pricePerKWh: number; currency: "EUR" }

type Compass        = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
type HeatSourceKind = "gas" | "bottled_gas" | "oil" | "pellets" | "wood" | "district" | "heat_pump";
```

`ApplianceType` is listed in `engine/types.ts`; a new object needs an entry there and in
`domain/catalog.ts`.

Schedule rules:

- A range covers the minutes from `start` up to, but not including, `end`.
- If `end` is earlier than `start`, the range crosses midnight: `22:00–02:00` is 4 hours.
- `00:00–24:00` is the whole day; `24:00` is only valid as an end.
- A range with `start` equal to `end` is invalid (rejected on import, ignored by the engine).
- Overlapping ranges are merged, so no minute is counted twice.

Simulation rules:

- The hours at the warmest temperature (`warmFrom`, `warmTo`) are set from the season and the
  temperature when the user changes one of them; 35 °C and more stays from 10:30 to 19:30.
- Things used "so many times a day" are spread between 07:00 and 22:00, each at its own moments.
- For each minute an appliance draws `powerW` if a range covers that minute, otherwise `standbyW`.
  With a thermostat it draws the share of `powerW` that the room needs in that minute.
- Energy (kWh) = sum over the 1440 minutes of watts × 1 minute ÷ 60 000.
- Room energy = sum of its appliances; house energy = sum of all rooms.
- An appliance on a heat source gives `powerW` of heat and uses `powerW ÷ efficiency`: fuel, or
  electricity for a heat pump.
- Electricity comes from the solar panels first, then from the battery, then from the grid. "Solar
  panels only" objects come first in line and never use the grid. Without a grid, lamps, fridge and
  cooking are served before heating; when there is too little, everything gets less.
- Cost = electricity from the grid × price per kWh, plus fuel × its price, minus sold solar power. Monthly estimate = daily cost × 30. When stoves are not lit every day, days with
  and without a fire are simulated and averaged; the shown day is one with a fire.
- Appliances that cycle on and off by themselves (fridge, washing machine) use an
  average power in the presets.

The result of `simulateDay(project)`:

```ts
interface DayResult {
  totalW: number[];          // 1440 values: the load curve
  outsideC: number[];        // 1440 values: outdoor temperature
  appliances: ApplianceResult[];  // id, name, type, roomId, floorId, onMinutes, kWh, cost, profileW[1440]
  rooms: RoomResult[];       // id, name, floorId, floorName, kWh, cost, heat (temperatures, heat needed)
  totalKWh: number; heatingKWh: number;        // electricity
  fuels: FuelResult[]; electricityCost: number;  // fuel: kind, kWh, amount, unit, cost
  gridKWh: number; solarKWh: number; solarUnusedKWh: number; solarW: number[]; shortMinutes: number;
  peakW: number; peakMinute: number; worstCasePeakW: number;
  dailyCost: number; monthlyCost: number; daysPerMonth: number; currency: "EUR";
}
```

## Heat model

Each room stores heat and passes it to whatever is colder (`engine/thermalNetwork.ts`):

```
C · dT/dt = Σ G · (T_other − T) + heating
```

- **C**, heat stored: 165 kJ per degree and m² of floor (a medium-weight building; 25 kJ in a tent).
- **G**, heat passed on per degree: outside walls, windows, doors, roof where no room is above,
  ground where no room is below, fresh air, neighbouring rooms and the floors above / below.
- Insulation levels (W per m² and degree; fresh air in room volumes per hour). These are typical
  values for such houses, not measurements of a particular one:

  | Level  | Wall | Roof | Ground | Fresh air |
  |--------|------|------|--------|-----------|
  | none (canvas tent) | 5.0 | 5.0 | 2.0 | 2.5 |
  | low    | 1.4  | 1.0  | 0.8    | 1.0       |
  | medium | 0.55 | 0.35 | 0.45   | 0.6       |
  | high   | 0.25 | 0.18 | 0.25   | 0.4       |

  Windows have their own values (W per m² and degree; share of the sun's heat let in):
  single 5.0 / 85 %, old double 2.8 / 75 %, double 1.6 / 62 %, triple 1.1 / 50 %.
  Doors: front door 1.6, old or thin 3.0, simple metal garage door 6.5, insulated 2.0.
  With matching windows, high insulation needs about 27 % of the heat that low insulation needs.
- **Cooling down**: without heating, one room follows
  `T(t) = T_out + (T_start − T_out) · e^(−t·G/C)`: fast at first, then slower and slower.
  `tests/engine/heat.test.ts` compares the minute-by-minute result with this exact curve.
- **Floor heating** warms the floor first (100 kJ per degree and m²), which then warms the room.
  With a thermostat the floor gets at most 9 °C warmer than the wanted room temperature.
- **Air conditioners** move 3 units of heat per unit of electricity, heating or cooling.
- **Other appliances** warm their room too: lights, TV and fridge with all their electricity,
  oven and air fryer 90 %, stove 80 %, kettle 50 %, washing machine 30 %, water boiler 10 %. Own
  objects as the user says. The full list is in `engine/applianceHeat.ts`.
- **People**: an adult gives 80 W, a child 60 W while they are in the room.
- **Sunshine**: the sun's path at 50° north for January, March / September and July, clear-sky
  sunlight scaled by the hours of sunshine, through the windows (70 % of a window is glass) and
  as heat on walls and roof. Curtains inside let 60 % of it in, shutters outside 15 %. They close
  when the room gets warmer than wanted or it is hot outside.
- **Trees and houses around** take direct sun from walls and windows; the light from the sky stays. With
  leaves 20 % comes through (birch 35 %), without leaves in winter 60 % (70 %), in spring and autumn the
  middle of both; evergreen trees 20 % all year, buildings 0 %. A single tree has a crown like an egg; for
  every minute the app looks from 9 points of each window to the sun. A storey counts 2.8 m, so a low tree
  does not shade the rooms above. A whole side is in shadow all day, or in the morning / afternoon while
  the sun is below 45°.
- **Smart heating control**: while nobody is in a room (from its people and times) the wanted
  temperature is lower; heating starts 2 hours early. All heaters except fires stop in time.
- **Season**: a season without a plan uses the house exactly as its rooms say. With a plan, heaters,
  stoves, air conditioners and the outdoor pool are switched by it.
- **Open windows** (a choice of each season): while a room is too warm and it is cooler outside, up to
  150 m³ of air per hour and m² of window, at most 10 times the air of the room per hour.
- **Comfort**: in winter a room should hold its wanted temperature (up to 0.5 °C less). Too hot is more than
  26 °C for over an hour a day. With open windows the limit follows the weather:
  0.33 × mean outdoor temperature + 20.8 °C (EN 16798-1), between 26 and 30 °C. Without heating in the
  season, 18 °C is enough.
- **Open doors** between rooms pass 60 W per m² of door and degree, about 100 W per degree for a whole
  door. A door without a chosen room, or a closed one, changes nothing.
- **Places**: a radiator at an outside wall loses the heat that its 25 °C warmer back sends through the
  wall or window. A fridge uses 5 % more for every degree of warm air from a stove, oven or radiator
  nearby (full effect up to 15 cm, none from 80 cm).
- **Solar panels**: for every place, sunlight on the tilted panels × their power × 86 % for losses, minus 0.4 % for every
  degree the panel is warmer than 25 °C. Shadow leaves 20 % of the direct sun: all
  day, or in the morning / afternoon while the sun is below 45°. A battery loses
  5 % when charging and 5 % when giving the energy back.
- **Wood stove**: 4.1 kWh per kg of wood (pellets 4.8) × efficiency, spread evenly over the hours it
  burns. It has no thermostat.
- **Swimming pool**: the water loses heat to the air (8 W per m² and degree in a room, 20 outdoors),
  to the ground and by evaporation. A cover stops 92 % of the evaporation.
- **Thermostats** are calculated as running at partial power, the average of a real one
  switching on and off. `worstCasePeakW` is the peak if all of them are on together.
- The day is repeated until it starts and ends at the same temperatures, so the monthly
  estimate is not distorted by a starting temperature.

Simplifications: the app has no floor plan, so inside walls are shared among all rooms of a floor,
and doors between rooms matter only when the user says which room is behind them. Solar panels count trees always
with leaves, because even a shadow of branches stops much of their power. The small electricity a gas boiler needs is not included. Objects the user has not moved
stand where the app found space.

## Admin panel

For testing: fills the current house with synthetic weather, walls, windows, people, insulation and
heaters, or creates a random house, for winter, spring, summer or a heatwave (+40 °C for 9 hours). "Undo" brings back the previous house
(until the page is reloaded).

It is visible with `npm run dev`. In a built app add `?admin` to the address; `?admin=0` hides
it. This is not a login: anyone who knows the address can open it.

## Persistence: why localStorage

The houses are saved in the browser's `localStorage`, not in SQLite behind a Node server:

- **Installs anywhere.** SQLite from Node needs either a native module (`better-sqlite3`
  downloads prebuilt binaries or needs C++ build tools — fragile behind a basic npm mirror)
  or Node's built-in `node:sqlite`, which only exists from Node 22.5. localStorage needs nothing.
- **One house is small.** A project is a few kilobytes of JSON.
- **Easy to replace.** The UI only uses the `HouseRepository` interface (async on purpose).
  A server or SQLite backend is one new class implementing it, chosen in `src/main.tsx`.

Limits: data lives in one browser on one computer. Use **File > Save this house as a file**
to back it up or move it, and **Open a house from a file** to load it (the file is validated first).

Every house has its own entry, so a problem with one never touches the others. The single house of
earlier versions is taken over into the list; its old entry `home-energy-planner/project` is left as
it was. Data from older versions is converted when it is loaded (`domain/migrate.ts`), and the original
is kept under the same key with `/backup`. An unfinished edit, such as a room without a name, is not
saved until it is corrected, so it cannot replace the last good save.

## Extending

The engine is the place for new models. `simulateHouseDay` in `engine/heat.ts` goes through the day
minute by minute and decides what every object does; `simulateDay` turns that into energy and cost.
Planned features fit like this:

- **Regions and different days**: a model that gives several `Climate`s; run `simulateDay` on each.
- **Automation rules / scenarios**: produce a changed `Project` and run `simulateDay` on each.

When the data model changes, raise `SCHEMA_VERSION` and add a step in
`domain/migrate.ts` so old saved houses and exported files still load.

## License

[MIT](LICENSE)
