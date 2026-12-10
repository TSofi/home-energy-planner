import { useEffect, useRef, useState } from "react";
import type { Advice } from "../../domain/advice";
import type { SeasonResult } from "../../domain/seasonCompare";
import type { DayResult, Project } from "../../engine";
import type { Reply, Request } from "./protocol";

/** The calculation waits until the project has not changed for this long, so dragging stays smooth. */
const SETTLE_MS = 120;

const startWorker = () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

export interface Simulation {
  /** The house the result belongs to; during a calculation it is the one before the last change. */
  project: Project;
  result: DayResult;
}

/**
 * Simulates the house in the background after every change. Used once for the
 * whole app: every page finds the result ready. `pending` is true while the
 * result does not yet show the last change.
 */
export function useSimulation(project: Project | null): { simulation: Simulation | null; pending: boolean } {
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const worker = useRef<Worker | null>(null);
  const last = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    worker.current = startWorker();
    return () => worker.current?.terminate();
  }, []);

  useEffect(() => {
    if (!project) return;
    const id = ++last.current;
    const timer = setTimeout(
      () => {
        const w = worker.current!;
        w.onmessage = ({ data }: MessageEvent<Reply>) => {
          if (data.job === "simulate" && data.id === last.current) setSimulation({ project, result: data.result });
        };
        const request: Request = { id, job: "simulate", project };
        w.postMessage(request);
      },
      first.current ? 0 : SETTLE_MS,
    );
    first.current = false;
    return () => clearTimeout(timer);
  }, [project]);

  return { simulation, pending: simulation?.project !== project };
}

export interface AdviceState {
  advice: Advice[];
  done: number;
  total: number;
}

/** Tries out improvements in a worker of its own; starts again when the house changes. */
export function useAdvice(simulation: Simulation): AdviceState | null {
  const [state, setState] = useState<(AdviceState & { of: Simulation }) | null>(null);
  useEffect(() => {
    const worker = startWorker();
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.job === "advise") setState({ of: simulation, advice: data.advice, done: data.done, total: data.total });
    };
    const request: Request = { id: 1, job: "advise", project: simulation.project, result: simulation.result };
    worker.postMessage(request);
    return () => worker.terminate();
  }, [simulation]);
  return state?.of === simulation ? state : null;
}

/** The house in all seasons, calculated in a worker of its own. */
export function useSeasons(simulation: Simulation): SeasonResult[] | null {
  const [state, setState] = useState<{ of: Simulation; seasons: SeasonResult[] } | null>(null);
  useEffect(() => {
    const worker = startWorker();
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.job === "seasons") setState({ of: simulation, seasons: data.seasons });
    };
    const request: Request = { id: 1, job: "seasons", project: simulation.project };
    worker.postMessage(request);
    return () => worker.terminate();
  }, [simulation]);
  return state?.of === simulation ? state.seasons : null;
}
