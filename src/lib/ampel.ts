import type {
  ActiveBaseline,
  AmpelColor,
  AmpelPhase,
  AmpelResult,
  AmpelSignal,
  CheckinRow,
} from "./types";

function n(value: number, digits = 0): string {
  return new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export type AmpelInput = {
  hrBpm: number | null;
  rmssdMs: number | null;
  sdnnMs: number | null;
  signalQuality: string | null;
  pitchDeviationPct: number | null;
  voicedRatio: number | null;
  pauseRatio: number | null;
  speakingPace: number | null;
  reactionMedianMs: number | null;
  reactionSdMs: number | null;
  nogoErrors: number | null;
  caffeine: boolean | null;
  sleepQuality: number | null;
  calmFocus: number | null;
};

function worse(a: AmpelColor, b: AmpelColor): AmpelColor {
  const rank = { green: 0, yellow: 1, red: 2 };
  return rank[a] >= rank[b] ? a : b;
}

function signal(
  key: string,
  label: string,
  level: AmpelSignal["level"],
  detail: string,
): AmpelSignal {
  return { key, label, level, detail };
}

export function computeAmpel(
  input: AmpelInput,
  baseline: ActiveBaseline,
  closedTrades: number,
): AmpelResult {
  const phase: AmpelPhase = closedTrades >= 20 ? "calibrated" : "learning";
  const signals: AmpelSignal[] = [];
  let color: AmpelColor = "green";

  const bump = (level: AmpelSignal["level"]) => {
    if (level === "yellow" || level === "red") color = worse(color, level);
  };

  if (input.hrBpm != null && baseline.ppg.hrBpm != null) {
    const delta = input.hrBpm - baseline.ppg.hrBpm;
    let level: AmpelSignal["level"] = "ok";
    if (delta >= 15) level = "red";
    else if (delta >= 8) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "hr",
        "Puls",
        level,
        `${n(input.hrBpm)} BPM vs. Baseline ${n(baseline.ppg.hrBpm)} BPM (${delta >= 0 ? "+" : ""}${n(delta)})`,
      ),
    );
  } else if (input.hrBpm != null) {
    signals.push(signal("hr", "Puls", "missing", `${n(input.hrBpm)} BPM – noch keine Puls-Baseline`));
  } else {
    signals.push(signal("hr", "Puls", "missing", "Keine Pulsmessung"));
  }

  if (input.rmssdMs != null && baseline.ppg.rmssdMs != null && baseline.ppg.rmssdMs > 0) {
    const ratio = input.rmssdMs / baseline.ppg.rmssdMs;
    let level: AmpelSignal["level"] = "ok";
    if (ratio < 0.6) level = "red";
    else if (ratio < 0.8) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "hrv",
        "HRV RMSSD",
        level,
        `${n(input.rmssdMs)} ms vs. Baseline ${n(baseline.ppg.rmssdMs)} ms (${n(ratio * 100)} %)`,
      ),
    );
  } else if (input.rmssdMs != null) {
    signals.push(signal("hrv", "HRV RMSSD", "missing", `${n(input.rmssdMs)} ms – noch keine HRV-Baseline`));
  } else {
    signals.push(signal("hrv", "HRV RMSSD", "missing", "Keine HRV-Messung"));
  }

  if (input.sdnnMs != null && baseline.ppg.sdnnMs != null && baseline.ppg.sdnnMs > 0) {
    const ratio = input.sdnnMs / baseline.ppg.sdnnMs;
    let level: AmpelSignal["level"] = "ok";
    if (ratio < 0.6) level = "red";
    else if (ratio < 0.8) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "sdnn",
        "SDNN",
        level,
        `${n(input.sdnnMs)} ms vs. Baseline ${n(baseline.ppg.sdnnMs)} ms`,
      ),
    );
  }

  if (input.signalQuality === "poor") {
    bump("yellow");
    signals.push(signal("quality", "Signalqualität", "yellow", "PPG-Signal war schlecht – Werte nur eingeschränkt belastbar"));
  } else if (input.signalQuality === "medium") {
    signals.push(signal("quality", "Signalqualität", "ok", "PPG-Signal mittel"));
  }

  if (input.pitchDeviationPct != null) {
    const abs = Math.abs(input.pitchDeviationPct);
    let level: AmpelSignal["level"] = "ok";
    if (abs >= 15) level = "red";
    else if (abs >= 8) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "pitch",
        "Stimmhöhe",
        level,
        `${input.pitchDeviationPct >= 0 ? "+" : ""}${n(input.pitchDeviationPct, 1)} % gegenüber Baseline`,
      ),
    );
  } else if (baseline.voice.pitchHz == null) {
    signals.push(signal("pitch", "Stimmhöhe", "missing", "Noch keine Stimm-Baseline"));
  }

  if (input.pauseRatio != null && baseline.voice.pauseRatio != null) {
    const delta = input.pauseRatio - baseline.voice.pauseRatio;
    let level: AmpelSignal["level"] = "ok";
    if (delta >= 0.22) level = "red";
    else if (delta >= 0.12) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "pause",
        "Pausenanteil",
        level,
        `${n(input.pauseRatio * 100)} % vs. Baseline ${n(baseline.voice.pauseRatio * 100)} %`,
      ),
    );
  }

  if (input.speakingPace != null && baseline.voice.speakingPace != null && baseline.voice.speakingPace > 0) {
    const ratio = input.speakingPace / baseline.voice.speakingPace;
    let level: AmpelSignal["level"] = "ok";
    if (ratio >= 1.35 || ratio <= 0.65) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "pace",
        "Sprechtempo",
        level,
        `${n(input.speakingPace, 2)} vs. Baseline ${n(baseline.voice.speakingPace, 2)}`,
      ),
    );
  }

  if (input.reactionMedianMs != null && input.reactionMedianMs < 120) {
    bump("yellow");
    signals.push(signal("rt", "Reaktionszeit", "yellow", `${n(input.reactionMedianMs)} ms – unplausibel schnell, bitte Test wiederholen`));
  } else if (input.reactionMedianMs != null && baseline.reaction.medianMs != null) {
    const delta = input.reactionMedianMs - baseline.reaction.medianMs;
    let level: AmpelSignal["level"] = "ok";
    if (delta >= 80) level = "red";
    else if (delta >= 40) level = "yellow";
    bump(level);
    signals.push(
      signal(
        "rt",
        "Reaktionszeit",
        level,
        `${n(input.reactionMedianMs)} ms vs. Baseline ${n(baseline.reaction.medianMs)} ms`,
      ),
    );
  } else if (input.reactionMedianMs != null) {
    signals.push(
      signal("rt", "Reaktionszeit", "missing", `${n(input.reactionMedianMs)} ms – noch keine Reaktions-Baseline`),
    );
  }

  if (input.reactionSdMs != null && baseline.reaction.sdMs != null) {
    const delta = input.reactionSdMs - baseline.reaction.sdMs;
    let level: AmpelSignal["level"] = "ok";
    if (delta >= 70) level = "yellow";
    bump(level);
    signals.push(
      signal("rt-sd", "Reaktions-Konstanz", level, `Streuung ${n(input.reactionSdMs)} ms vs. ${n(baseline.reaction.sdMs)} ms`),
    );
  }

  if (input.nogoErrors != null) {
    let level: AmpelSignal["level"] = "ok";
    if (input.nogoErrors >= 2) level = "red";
    else if (input.nogoErrors >= 1) level = "yellow";
    bump(level);
    signals.push(
      signal("nogo", "Impulsfehler", level, `${input.nogoErrors} Fehlklick${input.nogoErrors === 1 ? "" : "s"} bei No-Go`),
    );
  }

  if (input.sleepQuality != null) {
    let level: AmpelSignal["level"] = "ok";
    if (input.sleepQuality <= 1) level = "red";
    else if (input.sleepQuality <= 2) level = "yellow";
    bump(level);
    signals.push(signal("sleep", "Schlaf", level, `Schlafqualität ${input.sleepQuality}/5`));
  }

  if (input.calmFocus != null) {
    let level: AmpelSignal["level"] = "ok";
    if (input.calmFocus <= 1) level = "red";
    else if (input.calmFocus <= 2) level = "yellow";
    bump(level);
    signals.push(signal("calm", "Ruhe/Fokus", level, `Subjektiv ${input.calmFocus}/5`));
  }

  if (input.caffeine) {
    const stressed =
      (input.hrBpm != null && baseline.ppg.hrBpm != null && input.hrBpm - baseline.ppg.hrBpm >= 8) ||
      (input.rmssdMs != null && baseline.ppg.rmssdMs != null && input.rmssdMs < baseline.ppg.rmssdMs * 0.85);
    const level: AmpelSignal["level"] = stressed ? "yellow" : "ok";
    bump(level);
    signals.push(
      signal(
        "caffeine",
        "Koffein",
        level,
        stressed ? "Koffein heute und Puls/HRV bereits auffällig" : "Koffein heute – allein kein Ausschluss",
      ),
    );
  } else if (input.caffeine === false) {
    signals.push(signal("caffeine", "Koffein", "ok", "Kein Koffein heute"));
  }

  const triggered = signals.filter((s) => s.level === "yellow" || s.level === "red");
  const missing: string[] = [];
  if (input.hrBpm == null && input.rmssdMs == null) missing.push("Puls/HRV");
  if (input.pitchDeviationPct == null && input.pauseRatio == null && input.speakingPace == null) missing.push("Stimme");
  if (input.reactionMedianMs == null) missing.push("Reaktion");
  const phaseLabel = phase === "learning" ? "Lernphase" : "Kalibriert";
  const colorLabel = color === "green" ? "Grün" : color === "yellow" ? "Gelb" : "Rot";
  let summary: string;
  if (missing.length === 3) {
    summary = `Ampel ${colorLabel} (${phaseLabel}): Physiologische Messungen fehlen. Die Einschätzung stützt sich nur auf Schlaf, Fokus und Koffein.`;
  } else if (color === "green") {
    summary = `Ampel Grün (${phaseLabel}): Die gemessenen Signale liegen nahe an deiner Baseline.`;
  } else if (color === "yellow") {
    summary = `Ampel Gelb (${phaseLabel}): ${triggered.length} Signal${triggered.length === 1 ? "" : "e"} weichen ab. Größe reduzieren oder Setup besonders streng prüfen.`;
  } else {
    summary = `Ampel Rot (${phaseLabel}): Mehrere oder starke Abweichungen. Heute eher nicht traden oder nur mit klar reduzierter Größe.`;
  }
  if (missing.length > 0 && missing.length < 3) {
    summary += ` Unvollständig: ${missing.join(", ")} fehlt.`;
  }

  return { color, phase, closedTrades, signals, summary };
}

export function inputFromCheckin(row: CheckinRow): AmpelInput {
  return {
    hrBpm: row.hr_bpm,
    rmssdMs: row.rmssd_ms,
    sdnnMs: row.sdnn_ms,
    signalQuality: row.signal_quality,
    pitchDeviationPct: row.pitch_deviation_pct,
    voicedRatio: row.voiced_ratio,
    pauseRatio: row.pause_ratio,
    speakingPace: row.speaking_pace,
    reactionMedianMs: row.reaction_median_ms,
    reactionSdMs: row.reaction_sd_ms,
    nogoErrors: row.nogo_errors,
    caffeine: row.caffeine,
    sleepQuality: row.sleep_quality,
    calmFocus: row.calm_focus,
  };
}
