import type { InsulationLevel } from "../engine";

/** Plain-language explanations behind the "i" buttons. */
export const GLOSSARY = {
  insulation: {
    title: "Insulation",
    text: [
      "How well the walls, windows, roof and floor keep the heat inside. You don't need to know the materials; pick what fits best:",
      "Low: the room gets cold soon after the heating stops. Typical for an old house that was never renovated, or a simple garage.",
      "Medium: an ordinary house, or an older one that was partly renovated.",
      "High: a new or well-renovated house. The room warms up faster and stays warm on about 30% of the heating a low-insulation room needs.",
      "Not sure? Choose Medium.",
    ],
  },
  outsideWalls: {
    title: "Outside walls",
    text: [
      "Count the walls of this room that have outdoors on the other side. A corner room usually has 2, a room in the middle of the house 1, a garage next to the house 3.",
      "More outside walls means more heat is lost.",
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
      "The app takes 05:00 as the coldest moment and 15:00 as the warmest.",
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
    text: ["How much electricity the appliance uses while it is running, in watts (W). It is printed on the label at the back or bottom, or in the manual."],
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

export const INSULATION_LABELS: Record<InsulationLevel, string> = { low: "Low", medium: "Medium", high: "High" };

/** Shown under the field for the chosen level. */
export const INSULATION_NOTES: Record<InsulationLevel, string> = {
  low: "The room quickly loses its heat when heating stops.",
  medium: "The room loses heat at an average pace.",
  high: "The room warms up quickly and stays warm on about 30% of the heating that low insulation needs.",
};
