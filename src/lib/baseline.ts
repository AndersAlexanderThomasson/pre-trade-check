import { median } from "./math";
import type { ActiveBaseline, BaselineRow } from "./types";

function lastGood(rows: BaselineRow[], kind: BaselineRow["kind"], limit = 5): BaselineRow[] {
  return rows
    .filter((r) => r.kind === kind)
    .filter((r) => (kind === "ppg" ? r.signal_quality !== "poor" : true))
    .filter((r) => (kind === "voice" ? (r.pitch_hz ?? 0) > 0 : true))
    .filter((r) => (kind === "reaction" ? (r.reaction_median_ms ?? 0) >= 120 : true))
    .slice(0, limit);
}

function med(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v));
  return nums.length ? median(nums) : null;
}

export function activeBaseline(rows: BaselineRow[]): ActiveBaseline {
  const ppg = lastGood(rows, "ppg");
  const voice = lastGood(rows, "voice");
  const reaction = lastGood(rows, "reaction");
  return {
    ppg: {
      hrBpm: med(ppg.map((r) => r.hr_bpm)),
      rmssdMs: med(ppg.map((r) => r.rmssd_ms)),
      sdnnMs: med(ppg.map((r) => r.sdnn_ms)),
      count: rows.filter((r) => r.kind === "ppg").length,
      lastAt: ppg[0]?.created_at ?? null,
    },
    voice: {
      pitchHz: med(voice.map((r) => r.pitch_hz)),
      voicedRatio: med(voice.map((r) => r.voiced_ratio)),
      pauseRatio: med(voice.map((r) => r.pause_ratio)),
      speakingPace: med(voice.map((r) => r.speaking_pace)),
      count: rows.filter((r) => r.kind === "voice").length,
      lastAt: voice[0]?.created_at ?? null,
    },
    reaction: {
      medianMs: med(reaction.map((r) => r.reaction_median_ms)),
      sdMs: med(reaction.map((r) => r.reaction_sd_ms)),
      nogoErrors: med(reaction.map((r) => r.nogo_errors)),
      count: rows.filter((r) => r.kind === "reaction").length,
      lastAt: reaction[0]?.created_at ?? null,
    },
  };
}
