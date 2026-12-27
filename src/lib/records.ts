import { sql } from "./db";
import type { BaselineRow, CheckinRow, SettingsRow } from "./types";

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function asNum(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true";
}

function asTags(value: unknown): string[] | null {
  if (value == null) return null;
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function mapBaseline(row: Record<string, unknown>): BaselineRow {
  return {
    id: String(row.id),
    kind: row.kind as BaselineRow["kind"],
    hr_bpm: asNum(row.hr_bpm),
    rmssd_ms: asNum(row.rmssd_ms),
    sdnn_ms: asNum(row.sdnn_ms),
    signal_quality: row.signal_quality == null ? null : String(row.signal_quality),
    pitch_hz: asNum(row.pitch_hz),
    voiced_ratio: asNum(row.voiced_ratio),
    pause_ratio: asNum(row.pause_ratio),
    pause_count: asNum(row.pause_count),
    speaking_pace: asNum(row.speaking_pace),
    reaction_median_ms: asNum(row.reaction_median_ms),
    reaction_sd_ms: asNum(row.reaction_sd_ms),
    nogo_errors: asNum(row.nogo_errors),
    duration_s: asNum(row.duration_s),
    created_at: asIso(row.created_at),
  };
}

export function mapCheckin(row: Record<string, unknown>): CheckinRow {
  let breakdown = row.ampel_breakdown;
  if (typeof breakdown === "string") {
    try {
      breakdown = JSON.parse(breakdown);
    } catch {
      breakdown = null;
    }
  }
  return {
    id: String(row.id),
    status: row.status as CheckinRow["status"],
    ticker: String(row.ticker),
    direction: row.direction as CheckinRow["direction"],
    setup_type: row.setup_type == null ? null : String(row.setup_type),
    caffeine: row.caffeine == null ? null : asBool(row.caffeine),
    sleep_quality: asNum(row.sleep_quality),
    calm_focus: asNum(row.calm_focus),
    rationale: row.rationale == null ? null : String(row.rationale),
    ppg_skipped: asBool(row.ppg_skipped),
    ppg_manual: asBool(row.ppg_manual),
    hr_bpm: asNum(row.hr_bpm),
    rmssd_ms: asNum(row.rmssd_ms),
    sdnn_ms: asNum(row.sdnn_ms),
    signal_quality: row.signal_quality == null ? null : String(row.signal_quality),
    ppg_duration_s: asNum(row.ppg_duration_s),
    voice_skipped: asBool(row.voice_skipped),
    pitch_hz: asNum(row.pitch_hz),
    pitch_deviation_pct: asNum(row.pitch_deviation_pct),
    voiced_ratio: asNum(row.voiced_ratio),
    pause_count: asNum(row.pause_count),
    pause_ratio: asNum(row.pause_ratio),
    speaking_pace: asNum(row.speaking_pace),
    voice_duration_s: asNum(row.voice_duration_s),
    reaction_skipped: asBool(row.reaction_skipped),
    reaction_median_ms: asNum(row.reaction_median_ms),
    reaction_sd_ms: asNum(row.reaction_sd_ms),
    nogo_errors: asNum(row.nogo_errors),
    go_misses: asNum(row.go_misses),
    trial_count: asNum(row.trial_count),
    ampel: (row.ampel as CheckinRow["ampel"]) ?? null,
    ampel_phase: (row.ampel_phase as CheckinRow["ampel_phase"]) ?? null,
    ampel_breakdown: (breakdown as CheckinRow["ampel_breakdown"]) ?? null,
    outcome: (row.outcome as CheckinRow["outcome"]) ?? null,
    r_multiple: asNum(row.r_multiple),
    pnl: asNum(row.pnl),
    rule_adherence: (row.rule_adherence as CheckinRow["rule_adherence"]) ?? null,
    tags: asTags(row.tags),
    reflection: row.reflection == null ? null : String(row.reflection),
    closed_at: row.closed_at == null ? null : asIso(row.closed_at),
    created_at: asIso(row.created_at),
  };
}

export async function listBaselines(ownerKey: string): Promise<BaselineRow[]> {
  const rows = await sql<Record<string, unknown>>(
    "select * from baselines where owner_key = $1 order by created_at desc",
    [ownerKey],
  );
  return rows.map(mapBaseline);
}

export async function listCheckins(ownerKey: string): Promise<CheckinRow[]> {
  const rows = await sql<Record<string, unknown>>(
    "select * from checkins where owner_key = $1 order by created_at desc",
    [ownerKey],
  );
  return rows.map(mapCheckin);
}

export async function getSettings(ownerKey: string): Promise<SettingsRow> {
  const rows = await sql<Record<string, unknown>>("select * from settings where owner_key = $1", [ownerKey]);
  if (rows[0]) {
    return {
      ppg_duration_s: asNum(rows[0].ppg_duration_s) ?? 45,
      voice_duration_s: asNum(rows[0].voice_duration_s) ?? 20,
    };
  }
  return { ppg_duration_s: 45, voice_duration_s: 20 };
}

export async function closedTradeCount(ownerKey: string): Promise<number> {
  const rows = await sql<{ n: string | number }>(
    "select count(*)::int as n from checkins where owner_key = $1 and status = 'closed'",
    [ownerKey],
  );
  return Number(rows[0]?.n ?? 0);
}
