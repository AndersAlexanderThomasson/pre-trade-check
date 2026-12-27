import { mean } from "./math";
import type { ActiveBaseline, CheckinRow, GroupStats, Pattern } from "./types";
import { AMPEL_LABEL } from "./types";

function closed(rows: CheckinRow[]): CheckinRow[] {
  return rows.filter((r) => r.status === "closed" && r.outcome);
}

function statsFor(label: string, key: string, rows: CheckinRow[]): GroupStats {
  const n = rows.length;
  if (n === 0) return { key, label, n, winrate: null, avgR: null, ruleRate: null };
  const wins = rows.filter((r) => r.outcome === "win").length;
  const rValues = rows.map((r) => r.r_multiple).filter((v): v is number => v != null);
  const ruled = rows.filter((r) => r.rule_adherence === "yes").length;
  return {
    key,
    label,
    n,
    winrate: wins / n,
    avgR: rValues.length ? mean(rValues) : null,
    ruleRate: ruled / n,
  };
}

export function groupedStats(rows: CheckinRow[], baseline: ActiveBaseline) {
  const done = closed(rows);
  const byAmpel = (["green", "yellow", "red"] as const).map((color) =>
    statsFor(AMPEL_LABEL[color], color, done.filter((r) => r.ampel === color)),
  );

  const hrv = [
    statsFor(
      "HRV unter Baseline",
      "hrv-low",
      done.filter((r) => r.rmssd_ms != null && baseline.ppg.rmssdMs != null && r.rmssd_ms < baseline.ppg.rmssdMs * 0.85),
    ),
    statsFor(
      "HRV nahe/über Baseline",
      "hrv-ok",
      done.filter((r) => r.rmssd_ms != null && baseline.ppg.rmssdMs != null && r.rmssd_ms >= baseline.ppg.rmssdMs * 0.85),
    ),
  ];

  const pulse = [
    statsFor(
      "Puls erhöht",
      "hr-high",
      done.filter((r) => r.hr_bpm != null && baseline.ppg.hrBpm != null && r.hr_bpm >= baseline.ppg.hrBpm + 8),
    ),
    statsFor(
      "Puls nahe Baseline",
      "hr-ok",
      done.filter((r) => r.hr_bpm != null && baseline.ppg.hrBpm != null && r.hr_bpm < baseline.ppg.hrBpm + 8),
    ),
  ];

  const voice = [
    statsFor(
      "Stimme abweichend",
      "voice-off",
      done.filter((r) => r.pitch_deviation_pct != null && Math.abs(r.pitch_deviation_pct) >= 8),
    ),
    statsFor(
      "Stimme nahe Baseline",
      "voice-ok",
      done.filter((r) => r.pitch_deviation_pct != null && Math.abs(r.pitch_deviation_pct) < 8),
    ),
  ];

  const reaction = [
    statsFor(
      "Langsam oder Fehlklicks",
      "rt-bad",
      done.filter(
        (r) =>
          (r.nogo_errors ?? 0) >= 1 ||
          (r.reaction_median_ms != null &&
            baseline.reaction.medianMs != null &&
            r.reaction_median_ms >= baseline.reaction.medianMs + 40),
      ),
    ),
    statsFor(
      "Reaktion stabil",
      "rt-ok",
      done.filter(
        (r) =>
          (r.nogo_errors ?? 0) === 0 &&
          r.reaction_median_ms != null &&
          (baseline.reaction.medianMs == null || r.reaction_median_ms < baseline.reaction.medianMs + 40),
      ),
    ),
  ];

  const caffeine = [
    statsFor("Koffein ja", "caf-yes", done.filter((r) => r.caffeine === true)),
    statsFor("Koffein nein", "caf-no", done.filter((r) => r.caffeine === false)),
  ];

  const sleep = [
    statsFor("Schlaf 1–2", "sleep-low", done.filter((r) => (r.sleep_quality ?? 5) <= 2)),
    statsFor("Schlaf 3–5", "sleep-ok", done.filter((r) => (r.sleep_quality ?? 0) >= 3)),
  ];

  return { byAmpel, hrv, pulse, voice, reaction, caffeine, sleep, closedCount: done.length };
}

function comparePattern(
  title: string,
  worse: GroupStats,
  better: GroupStats,
  worseWord: string,
): Pattern | null {
  if (worse.n < 3 || better.n < 3 || worse.winrate == null || better.winrate == null) return null;
  const gap = better.winrate - worse.winrate;
  const rGap = (better.avgR ?? 0) - (worse.avgR ?? 0);
  if (gap < 0.12 && rGap < 0.35) return null;
  const severity: Pattern["severity"] = gap >= 0.25 || rGap >= 0.7 ? "bad" : "warn";
  return {
    title,
    detail: `${worseWord}: Winrate ${Math.round(worse.winrate * 100)} % (n=${worse.n}), Ø R ${fmt(worse.avgR)}. Vergleich: ${Math.round(better.winrate * 100)} % (n=${better.n}), Ø R ${fmt(better.avgR)}.`,
    severity,
  };
}

function fmt(v: number | null): string {
  if (v == null) return "–";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
}

export function detectPatterns(rows: CheckinRow[], baseline: ActiveBaseline): Pattern[] {
  const done = closed(rows);
  if (done.length < 5) return [];
  const g = groupedStats(rows, baseline);
  const patterns: Pattern[] = [];
  const red = g.byAmpel.find((s) => s.key === "red");
  const green = g.byAmpel.find((s) => s.key === "green");
  const yellow = g.byAmpel.find((s) => s.key === "yellow");
  if (red && green) {
    const p = comparePattern("Rote Ampel und schwächere Ergebnisse", red, green, "Bei Rot");
    if (p) patterns.push(p);
  }
  if (yellow && green) {
    const p = comparePattern("Gelbe Ampel und schwächere Ergebnisse", yellow, green, "Bei Gelb");
    if (p) patterns.push(p);
  }
  const pairs: Array<[string, GroupStats, GroupStats, string]> = [
    ["HRV unter Baseline", g.hrv[0], g.hrv[1], "Bei niedriger HRV"],
    ["Erhöhter Puls", g.pulse[0], g.pulse[1], "Bei erhöhtem Puls"],
    ["Stimm-Abweichung", g.voice[0], g.voice[1], "Bei abweichender Stimme"],
    ["Impuls / Reaktion", g.reaction[0], g.reaction[1], "Bei langsamer Reaktion oder Fehlklicks"],
    ["Koffein", g.caffeine[0], g.caffeine[1], "Mit Koffein"],
    ["Schlechter Schlaf", g.sleep[0], g.sleep[1], "Bei Schlaf 1–2"],
  ];
  for (const [title, worse, better, word] of pairs) {
    const p = comparePattern(title, worse, better, word);
    if (p) patterns.push(p);
  }

  const ruleBreaks = done.filter((r) => r.rule_adherence === "no" || r.rule_adherence === "partial");
  if (ruleBreaks.length >= 3) {
    const wr = ruleBreaks.filter((r) => r.outcome === "win").length / ruleBreaks.length;
    patterns.push({
      title: "Regelbrüche",
      detail: `${ruleBreaks.length} Trades mit teilweiser oder fehlender Regeltreue, Winrate ${Math.round(wr * 100)} %.`,
      severity: wr < 0.45 ? "bad" : "warn",
    });
  }
  return patterns;
}

export function overallStats(rows: CheckinRow[]) {
  const done = closed(rows);
  return statsFor("Gesamt", "all", done);
}
