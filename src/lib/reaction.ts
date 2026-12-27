import { median, stdev } from "./math";

export type TrialKind = "go" | "nogo";

export type TrialResult = {
  kind: TrialKind;
  tapped: boolean;
  reactionMs: number | null;
  falseTap: boolean;
  miss: boolean;
};

export type ReactionMetrics = {
  medianMs: number;
  sdMs: number;
  nogoErrors: number;
  goMisses: number;
  trialCount: number;
};

export function scoreReaction(trials: TrialResult[]): ReactionMetrics {
  const goTimes = trials
    .filter((t) => t.kind === "go" && t.reactionMs != null && !t.miss && (t.reactionMs as number) >= 120)
    .map((t) => t.reactionMs as number);
  return {
    medianMs: goTimes.length ? Math.round(median(goTimes)) : 0,
    sdMs: goTimes.length ? Math.round(stdev(goTimes)) : 0,
    nogoErrors: trials.filter((t) => t.falseTap).length,
    goMisses: trials.filter((t) => t.miss).length,
    trialCount: trials.length,
  };
}

export function buildTrials(count = 8): TrialKind[] {
  const nogo = Math.max(2, Math.round(count * 0.3));
  const kinds: TrialKind[] = Array.from({ length: count }, (_, i) => (i < nogo ? "nogo" : "go"));
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  return kinds;
}
