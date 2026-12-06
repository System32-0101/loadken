import { classifyIntents } from "../packages/core/src/index.ts";
import { cases } from "./cases.ts";
import { realCases, realUnseenCases } from "./cases-real.ts";
import { unseenCases } from "./cases-unseen.ts";
import tuning from "./prompts-tuning.json" with { type: "json" };
import unseen from "./prompts-unseen.json" with { type: "json" };

/** F1 over every intent of every prompt: 1 is perfect. */
function f1(prompts: { prompt: string; intents: string[] }[]): number {
  let hits = 0;
  let total = 0;
  for (const { prompt, intents } of prompts) {
    const found = Object.keys(classifyIntents(prompt));
    hits += found.filter((intent) => intents.includes(intent)).length;
    total += found.length + intents.length;
  }
  return (2 * hits) / total;
}

export const intentScores = {
  /** Prompts the vocabulary was written with. */
  known: f1([...cases, ...realCases, ...tuning]),
  /** The honest score. Never add words to the taxonomy because of these prompts. */
  unseen: f1([...unseen, ...unseenCases, ...realUnseenCases]),
};
