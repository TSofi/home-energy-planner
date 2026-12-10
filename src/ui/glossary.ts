import type { Compass, DoorKind, GlassType, InsulationLevel, Season, ShadeType } from "../engine";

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
      "The app takes 05:00 as the coldest moment.",
    ],
  },
  warmTimes: {
    title: "From – until",
    text: [
      "Between these two times the outdoor temperature stays at its highest value. Before and after it rises and falls slowly, as you see in the small picture.",
      "Example: a heatwave with 40 °C from 10:30 until 19:30. On a normal day it is the warmest from about 14:00 until 16:00.",
    ],
  },
  sunshine: {
    title: "Hours of sunshine",
    text: ["How long the sun is not hidden by clouds. Weather forecasts show this number. 0 = grey all day, 14 = a clear summer day."],
  },
  season: {
    title: "Time of year",
    text: [
      "Decides how high the sun climbs and how long the day is. In winter the sun is low and shines deep into the room; in summer it is high.",
      "The sun's path is the one of Central Europe.",
    ],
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
    text: [
      "The hours in which this object is allowed to work. All day (00:00–24:00) is normal for a radiator with a thermostat: it then decides by itself when to heat.",
      "Enter shorter times if you switch it off at night, or if you light the stove only in the evening.",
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
  garden: {
    title: "Garden",
    text: ["Things outside the house. A pool in a room belongs to that room: open it and add the pool there."],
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

export const INSULATION_LABELS: Record<InsulationLevel, string> = { none: "None (tent)", low: "Low", medium: "Medium", high: "High" };

/** Shown under the field for the chosen level. */
export const INSULATION_NOTES: Record<InsulationLevel, string> = {
  none: "Only canvas or thin boards: as cold as outside soon after heating stops.",
  low: "The room quickly loses its heat when heating stops.",
  medium: "The room loses heat at an average pace.",
  high: "The room warms up quickly and stays warm on about 30% of the heating that low insulation needs.",
};

export const COMPASS_LABELS: Record<Compass, string> = {
  N: "North",
  NE: "North-east",
  E: "East",
  SE: "South-east",
  S: "South",
  SW: "South-west",
  W: "West",
  NW: "North-west",
};

export const SEASON_LABELS: Record<Season, string> = { winter: "Winter", spring: "Spring or autumn", summer: "Summer" };

export const GLASS_LABELS: Record<GlassType, string> = {
  single: "Single glass",
  double_old: "Old double glass",
  double: "Double glass",
  triple: "Triple glass",
};

export const SHADE_LABELS: Record<ShadeType, string> = {
  none: "None",
  inside: "Curtains or blinds inside",
  outside: "Shutters or blinds outside",
};

export const DOOR_LABELS: Record<DoorKind, string> = {
  inside: "To another room",
  front: "Front door",
  front_old: "Old or thin front door",
  garage: "Garage door, simple metal",
  garage_insulated: "Garage door, insulated",
};
