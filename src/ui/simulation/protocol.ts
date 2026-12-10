import type { DayResult, Project } from "../../engine";
import type { Advice } from "../../domain/advice";

/** Messages between the page and the background worker. */
export type Request = { id: number; job: "simulate"; project: Project } | { id: number; job: "advise"; project: Project; result: DayResult };

export type Reply =
  | { id: number; job: "simulate"; result: DayResult }
  /** Sent after every idea, so the list can grow while the rest is tried out. */
  | { id: number; job: "advise"; advice: Advice[]; done: number; total: number };
