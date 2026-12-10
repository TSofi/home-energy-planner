/// <reference lib="webworker" />
import { byBenefit, ideasFor, tryIdea, type Advice } from "../../domain/advice";
import { compareSeasons } from "../../domain/seasonCompare";
import { simulateHouse } from "../../domain/simulateHouse";
import type { Reply, Request } from "./protocol";

/** Calculates outside the page, so the page never freezes. */
const post = (reply: Reply) => self.postMessage(reply);

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.job === "simulate") return post({ id: data.id, job: "simulate", result: simulateHouse(data.project) });
  if (data.job === "seasons") return post({ id: data.id, job: "seasons", seasons: compareSeasons(data.project) });

  const ideas = ideasFor(data.project, data.result);
  const advice: Advice[] = [];
  const report = (done: number) => post({ id: data.id, job: "advise", advice: [...advice].sort(byBenefit), done, total: ideas.length });
  report(0);
  ideas.forEach((idea, i) => {
    const tried = tryIdea(data.project, data.result, idea);
    if (tried) advice.push(tried);
    report(i + 1);
  });
};
