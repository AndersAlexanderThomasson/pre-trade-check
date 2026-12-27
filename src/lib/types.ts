export type AmpelColor = "green" | "yellow" | "red";
export type AmpelPhase = "learning" | "calibrated";
export type SignalQuality = "good" | "medium" | "poor";
export type Direction = "long" | "short";
export type CheckinStatus = "open" | "closed";
export type Outcome = "win" | "loss" | "breakeven";
export type RuleAdherence = "yes" | "partial" | "no";
export type BaselineKind = "ppg" | "voice" | "reaction";

export type AmpelSignal = {
  key: string;
  label: string;
  level: AmpelColor | "ok" | "missing";
  detail: string;
};

export type AmpelResult = {
  color: AmpelColor;
  phase: AmpelPhase;
  closedTrades: number;
  signals: AmpelSignal[];
  summary: string;
};

export type BaselineRow = {
  id: string;
  kind: BaselineKind;
  hr_bpm: number | null;
  rmssd_ms: number | null;
  sdnn_ms: number | null;
  signal_quality: string | null;
  pitch_hz: number | null;
  voiced_ratio: number | null;
  pause_ratio: number | null;
  pause_count: number | null;
  speaking_pace: number | null;
  reaction_median_ms: number | null;
  reaction_sd_ms: number | null;
  nogo_errors: number | null;
  duration_s: number | null;
  created_at: string;
};

export type ActiveBaseline = {
  ppg: {
    hrBpm: number | null;
    rmssdMs: number | null;
    sdnnMs: number | null;
    count: number;
    lastAt: string | null;
  };
  voice: {
    pitchHz: number | null;
    voicedRatio: number | null;
    pauseRatio: number | null;
    speakingPace: number | null;
    count: number;
    lastAt: string | null;
  };
  reaction: {
    medianMs: number | null;
    sdMs: number | null;
    nogoErrors: number | null;
    count: number;
    lastAt: string | null;
  };
};

export type CheckinRow = {
  id: string;
  status: CheckinStatus;
  ticker: string;
  direction: Direction;
  setup_type: string | null;
  caffeine: boolean | null;
  sleep_quality: number | null;
  calm_focus: number | null;
  rationale: string | null;
  ppg_skipped: boolean;
  ppg_manual: boolean;
  hr_bpm: number | null;
  rmssd_ms: number | null;
  sdnn_ms: number | null;
  signal_quality: string | null;
  ppg_duration_s: number | null;
  voice_skipped: boolean;
  pitch_hz: number | null;
  pitch_deviation_pct: number | null;
  voiced_ratio: number | null;
  pause_count: number | null;
  pause_ratio: number | null;
  speaking_pace: number | null;
  voice_duration_s: number | null;
  reaction_skipped: boolean;
  reaction_median_ms: number | null;
  reaction_sd_ms: number | null;
  nogo_errors: number | null;
  go_misses: number | null;
  trial_count: number | null;
  ampel: AmpelColor | null;
  ampel_phase: AmpelPhase | null;
  ampel_breakdown: AmpelResult | null;
  outcome: Outcome | null;
  r_multiple: number | null;
  pnl: number | null;
  rule_adherence: RuleAdherence | null;
  tags: string[] | null;
  reflection: string | null;
  closed_at: string | null;
  created_at: string;
};

export type SettingsRow = {
  ppg_duration_s: number;
  voice_duration_s: number;
};

export type GroupStats = {
  key: string;
  label: string;
  n: number;
  winrate: number | null;
  avgR: number | null;
  ruleRate: number | null;
};

export type Pattern = {
  title: string;
  detail: string;
  severity: "info" | "warn" | "bad";
};

export const SETUP_TYPES = [
  "Breakout",
  "Pullback",
  "Range",
  "Trendfolge",
  "News",
  "Sonstiges",
] as const;

export const TRADE_TAGS = [
  "Sauber",
  "FOMO",
  "Revenge",
  "Zu früh raus",
  "Zu groß",
  "Ungeduldig",
] as const;

export const QUALITY_LABEL: Record<SignalQuality, string> = {
  good: "Gut",
  medium: "Mittel",
  poor: "Schlecht",
};

export const AMPEL_LABEL: Record<AmpelColor, string> = {
  green: "Grün",
  yellow: "Gelb",
  red: "Rot",
};
