import type { InsulationLevel } from "../engine";

export * from "../domain/labels";

/** Plain-language explanations behind the "i" buttons. */
export const GLOSSARY = {
  insulation: {
    title: "Insulation",
    text: [
      "How well the walls, roof and floor keep the heat inside. You don't need to know the materials; pick what fits best:",
      "None: a canvas tent. It is as cold as outside within an hour.",
      "Low: the room gets cold soon after the heating stops. Typical for an old house that was never renovated, or a simple garage.",
      "Medium: an ordinary house, or an older one that was partly renovated.",
      "High: a new or well-renovated house. The room warms up faster and stays warm on about 30% of the heating a low-insulation room needs.",
      "Not sure? Choose Medium. Windows have their own setting in the room view.",
    ],
  },
  outsideWalls: {
    title: "Outside walls",
    text: [
      "Tick it when the garden, the street or a terrace is on the other side of the wall. A corner room usually has 2 outside walls, a room in the middle of the house 1.",
      "Outside walls lose heat, and only they can have windows.",
    ],
  },
  targetTemp: {
    title: "Wanted temperature",
    text: [
      "How warm you want this room to be. Heaters with a thermostat stop when the room reaches it.",
      "Common values: living room 20–22 °C, bedroom 17–19 °C, bathroom 22–24 °C, garage 5–10 °C.",
    ],
  },
  outdoorTemp: {
    title: "Outdoor temperature",
    text: [
      "The lowest and highest temperature outside on the day you want to look at. The weather forecast shows both.",
      "The small picture shows how the app spreads them over the day. In a heatwave from 35 °C it stays hot from late morning until evening.",
    ],
  },
  sunshine: {
    title: "Hours of sunshine",
    text: ["How long the sun is not hidden by clouds. Weather forecasts show this number. 0 = grey all day, 14 = a clear summer day."],
  },
  season: {
    title: "Season",
    text: [
      "A house is used differently in winter and in summer: heating, stove, open windows, air conditioning. Each season has its own weather and its own settings.",
      "The first time you choose a season, the app asks what should change. Your rooms, walls and objects stay the same, and switching back brings back everything.",
    ],
  },
  seasonCompare: {
    title: "Every season",
    text: ["The same house, simulated in all three seasons. For a season you have not opened yet, the app uses the usual weather of Central Europe and its suggested settings."],
  },
  sun: {
    title: "Sunshine",
    text: [
      "Sun shining through a window is like a heater: a big south window can bring over 1000 W. The sun also warms the walls and the roof from outside.",
      "In winter this saves heating, in summer it makes rooms hot.",
    ],
  },
  people: {
    title: "Body heat",
    text: [
      "Every person warms the room: an adult gives about 80 W, a child about 60 W. A family of four gives as much as a small heater.",
      "It matters most in small and well-insulated rooms.",
    ],
  },
  heatSource: {
    title: "Where energy comes from, and what uses it",
    text: [
      "These are two different things. District heating, gas, wood or solar panels are where the energy comes from.",
      "A radiator, floor heating or a stove is the object in the room that gives the heat. A radiator can get its heat from district heating, from a gas boiler or from electricity.",
      "No electricity, for example in a tent? Untick it; the app then counts only what works without it.",
    ],
  },
  solarPower: {
    title: "Power of the panels",
    text: ["What all panels together give in full sunshine. It is on the offer or the bill, often written as kWp. One panel has about 0.4 kW; a family house often has 5 to 10 kW."],
  },
  solarSlope: {
    title: "Slope",
    text: ["How steep the panels stand: 0° lies flat, 90° stands upright like a wall. A normal roof has 30 to 45°."],
  },
  battery: {
    title: "Battery",
    text: ["Stores solar power for the evening and night. 0 = no battery. Home batteries usually have 5 to 15 kWh."],
  },
  heatingTimes: {
    title: "When it may be on",
    text: ["“All day” is normal for a heater with a thermostat: it decides by itself when to heat. Choose fixed times if you switch it off at night."],
  },
  fire: {
    title: "How much wood",
    text: [
      "The wood you burn in one evening. One log weighs about 1 to 1.5 kg, a basket full of logs 8 to 10 kg.",
      "The app calculates the heat from it: 1 kg of dry wood gives about 3 kWh in a normal stove. A fire has no thermostat, so the room can get warmer than you want.",
      "On the other days of the week the stove stays cold. The cost per month counts only the days with a fire.",
    ],
  },
  solarPlace: {
    title: "What makes a good place",
    text: [
      "Direction and slope: south with about 35° gives the most. East and west give about four fifths of that, but more in the morning and evening.",
      "Shadow: trees in the east take the morning sun, trees in the west the evening sun. The app keeps panels away from places where it is not worth it.",
      "Space: 1 kW of panels needs about 5 m² on a sloped roof, and 10 m² on a flat roof or in the garden, because the rows must not shade each other.",
    ],
  },
  houseShadow: {
    title: "Trees and houses around",
    text: [
      "Shadow on the windows keeps a room cooler in summer, but it also takes free heat from the sun in winter.",
      "A whole side: use this when many trees or a big house stand there. It counts for all rooms on this side.",
      "A single tree: open a room in the Room view, press “+ Tree outside” and drag it to its place. The app calculates at what time its shadow falls on the windows.",
      "The shadow on solar panels is asked when you choose their places.",
    ],
  },
  treeKind: {
    title: "Kind of tree",
    text: [
      "Trees that lose their leaves are the best kind near a house: shadow in summer, sun in winter. With leaves they let about 20% of the sun through, without leaves 60%.",
      "Birch and willow have a light crown: 35% in summer, 70% in winter. Fir, pine and high hedges stay dark all year: 20%. A building lets no sun through.",
    ],
  },
  roofDirection: {
    title: "How to find the direction",
    text: [
      "The app cannot know this, so please look it up. Open your house on an internet map: the top of the map is north, right is east.",
      "Or stand outside with the compass of your phone, with your back to the wall or roof side. You look the same way as it does.",
    ],
  },
  bulbs: {
    title: "Light bulbs",
    text: ["Count all bulbs that this switch turns on. The watts are printed on each bulb: LED 5 to 10 W, old bulbs 40 to 60 W. The heat of the bulbs warms the room and is counted too."],
  },
  heatPrice: {
    title: "Compare the prices",
    text: [
      "Gas is sold in m³, wood in kg, electricity in kWh, so the prices cannot be compared directly. This column shows what 1 kWh of heat in your room costs with each of them.",
      "It includes what is lost in the boiler or stove (the efficiency in the House tab). The lowest number is the cheapest heat.",
    ],
  },
  smartHeating: {
    title: "Smart heating control",
    text: [
      "Small devices on the radiators that follow a plan. The app lowers a room while nobody is there and warms it up again 2 hours before somebody comes. It uses the times you entered for the people in each room.",
      "It also stops every heater as soon as the sun or a fire makes the room warm. A wood stove cannot be controlled.",
    ],
  },
  openDoor: {
    title: "Doors between rooms",
    text: [
      "Choose the room behind the door to test what happens when it stays open: warm air flows through it and both rooms come closer to the same temperature.",
      "That is how a wood stove in the living room can also warm the kitchen. It is enough to set it in one of the two rooms.",
    ],
  },
  place: {
    title: "Does the place matter?",
    text: [
      "A radiator warms the wall behind it. At an outside wall some of this heat goes outdoors: about 1% with good insulation, 5% or more at thin walls or in front of a window.",
      "A radiator under the window still feels good, because it stops the cold air that falls from the glass.",
      "A fridge has to cool against the air around it, so it uses more next to a stove, an oven or a radiator.",
    ],
  },
  solarBalance: {
    title: "Power that is left over",
    text: [
      "Your house uses the solar power first, and the battery is filled. What is still left over goes to the grid, or is lost.",
      "A month here has 30 days like the day you see in each season. So it is a good estimate, not the exact bill.",
    ],
  },
  sellSolar: {
    title: "Selling solar power",
    text: ["The electricity company pays for power you send to the grid, usually much less than you pay for buying. The price is in your contract, often 0.04 to 0.12 EUR per kWh."],
  },
  verdict: {
    title: "How this is judged",
    text: [
      "The app tries every idea in a copy of your house and simulates it again. You only see ideas that help.",
      "The savings are for a month with the weather you entered. They do not include what the work or the new equipment costs.",
    ],
  },
  timesPerDay: {
    title: "Times a day",
    text: ["You only need to know how often and how long you use it. The app spreads these uses between 07:00 and 22:00."],
  },
  heatShare: {
    title: "Does it warm the room?",
    text: [
      "Almost all electricity turns into heat in the end. If the object stays in the room, choose “Yes”.",
      "Choose “No” when the energy leaves the room, for example when it charges a car or pumps water.",
    ],
  },
  heatingList: {
    title: "Heating and cooling",
    text: ["Objects whose job is to make the room warm or cool. You can have as many as you like, for example floor heating and three radiators."],
  },
  otherList: {
    title: "Other objects",
    text: [
      "They are here because they use electricity. They also warm the room a little, because electricity turns into heat.",
      "An LED lamp gives very little: 30 W is less than half of the heat of one person. A stove or an oven gives a lot while you cook.",
    ],
  },
  poolCover: {
    title: "Swimming times and cover",
    text: ["Water loses most of its heat because it evaporates. A cover stops that, so a covered pool needs only a small part of the heating. The app takes the cover off at the swimming times."],
  },
  pool: {
    title: "Swimming pool",
    text: ["A pool can be outside, in a room you already have, or in a new pool room in the basement or on the ground floor. A pool in a room also warms that room."],
  },
  addFloor: {
    title: "Floors",
    text: [
      "A new floor goes on top of the house and appears here, right above these buttons. A basement goes below the house.",
      "“One big room” makes a floor that is a single room as large as the floor below, for example a game room. Under the roof it gets sloped sides.",
    ],
  },
  roomShape: {
    title: "Shape of the room",
    text: ["Rectangle, L-shape (a rectangle with one corner missing) or oval. An oval with the same length and width is a circle."],
  },
  slopedRoof: {
    title: "Sloped roof",
    text: ["For a room directly under the roof. The two long walls are low, the middle is high. Roof windows can be added to the two roof sides."],
  },
  doorKind: {
    title: "Doors",
    text: ["Doors to the outside lose heat, a simple metal garage door most of all. Doors between rooms hardly matter for the heat and are shown for the picture."],
  },
  colors: {
    title: "Colours",
    text: [
      "Red: a heater that gives heat at this moment; the stronger the red, the more it works. It is not a warning.",
      "Blue: an air conditioner that cools. Yellow: another object that is switched on. Grey: off.",
    ],
  },
  efficiency: {
    title: "Efficiency",
    text: [
      "How much of the energy in the fuel really warms the house; the rest leaves through the chimney.",
      "Typical: gas boiler 90–95%, oil 85–90%, pellets 85%, wood stove 70%. If you don't know it, leave the number as it is.",
    ],
  },
  heatPump: {
    title: "Heat pump",
    text: [
      "A heat pump collects heat outdoors, so it gives more heat than the electricity it uses. 3 means: 1 kWh of electricity becomes 3 kWh of heat.",
      "The number is often called COP. It is lower on very cold days.",
    ],
  },
  glass: {
    title: "Glass",
    text: [
      "Count the panes: hold a light to the window, every pane shows its own reflection.",
      "Old double glass is from before about 1995. More panes keep the heat in better and let a little less sunshine through.",
    ],
  },
  shade: {
    title: "Sun protection",
    text: [
      "Curtains or blinds inside stop a part of the sun's heat. Shutters or blinds outside stop most of it, because the heat never gets through the glass.",
      "The app closes them by itself when it is hot outside or the room gets warmer than wanted, and leaves them open otherwise.",
    ],
  },
  fromLeft: {
    title: "From left corner",
    text: ["Stand in the room and look at the wall. Measure from the left corner to the edge of the window."],
  },
  topFaces: {
    title: "Direction of the house",
    text: [
      "The direction you look when you stand in the room and look out through this wall.",
      "A compass app on your phone shows it. It decides when the sun shines into which window.",
    ],
  },
  balance: {
    title: "Where the heat goes",
    text: [
      "All heat that enters and leaves the room at the chosen time. When more comes in than goes out, the room gets warmer.",
      "The longest bar under “Heat going out” shows where better insulation helps most.",
    ],
  },
  groundTemp: {
    title: "Ground temperature",
    text: ["How warm the soil under the house is. It changes very slowly: about 8–12 °C all year in much of Europe. If you don't know it, leave 10."],
  },
  thermostat: {
    title: "Thermostat",
    text: [
      "A switch that watches the room temperature. Ticked: during the on-periods the appliance only uses the electricity needed to hold the wanted temperature.",
      "Not ticked: it runs at full power for the whole on-period, even if the room gets too hot.",
    ],
  },
  standby: {
    title: "Standby power",
    text: ["Electricity an appliance uses while it is switched off but still plugged in, for example for a clock or a remote control. Often 0 to 3 W."],
  },
  power: {
    title: "Power",
    text: ["How much electricity the appliance uses while it is running, in watts (W). It is printed on the label at the back or bottom, or in the manual.", "For a radiator on gas, a heat pump or another heat source it is the heat the radiator can give."],
  },
  level: {
    title: "Level",
    text: ["The position of the floor: 0 is the ground floor, 1 the floor above it, -1 the basement. The app uses it to see which rooms touch the roof or the ground."],
  },
  kWh: {
    title: "Kilowatt-hour (kWh)",
    text: ["The unit on your electricity bill. A 1000 W heater running for one hour uses 1 kWh."],
  },
  peakPower: {
    title: "Peak power",
    text: [
      "The most electricity the house uses at one moment. If it is higher than your connection allows, the main fuse switches off.",
      "Thermostat heaters switch on and off all the time. The chart shows their average; the second number is the peak if all of them happen to be on together.",
    ],
  },
  onPerDay: {
    title: "On per day",
    text: ["For a heater with a thermostat this is the time at full power. A heater that works at half its power all day counts as 12 hours."],
  },
  heatNeeded: {
    title: "Heat needed",
    text: [
      "The heat that keeps this room at the wanted temperature in the coldest hour of the day.",
      "The percentage compares it with all heaters in the room: 30% means they work at less than a third of their power, over 100% means they are too weak for that hour.",
    ],
  },
  cooling: {
    title: "Why is the line curved?",
    text: [
      "A warm room loses heat quickly at first, because the difference to the outside is big. The closer it gets to the outdoor temperature, the slower it cools.",
      "This shape is called an exponential curve. Better insulation makes it flatter, colder weather makes it steeper.",
    ],
  },
} as const satisfies Record<string, { title: string; text: readonly string[] }>;

export type Term = keyof typeof GLOSSARY;

/** Shown under the field for the chosen level. */
export const INSULATION_NOTES: Record<InsulationLevel, string> = {
  none: "Only canvas or thin boards: as cold as outside soon after heating stops.",
  low: "The room quickly loses its heat when heating stops.",
  medium: "The room loses heat at an average pace.",
  high: "The room warms up quickly and stays warm on about 30% of the heating that low insulation needs.",
};

