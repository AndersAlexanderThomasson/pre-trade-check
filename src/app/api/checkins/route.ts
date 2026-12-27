import { computeAmpel } from "@/lib/ampel";
import { json, jsonError, ownerKey, requireViewer } from "@/lib/auth";
import { activeBaseline } from "@/lib/baseline";
import { sql } from "@/lib/db";
import { closedTradeCount, listBaselines, listCheckins } from "@/lib/records";
import { pitchDeviationPct } from "@/lib/voice";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const ticker = url.searchParams.get("ticker");
  const ampel = url.searchParams.get("ampel");
  let items = await listCheckins(ownerKey(identity));
  if (status === "open" || status === "closed") items = items.filter((r) => r.status === status);
  if (ticker) items = items.filter((r) => r.ticker.toLowerCase() === ticker.toLowerCase());
  if (ampel === "green" || ampel === "yellow" || ampel === "red") items = items.filter((r) => r.ampel === ampel);
  const tickers = [...new Set((await listCheckins(ownerKey(identity))).map((r) => r.ticker))].slice(0, 8);
  return json({ items, recentTickers: tickers });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Ungültige Daten", 400);
  const ticker = String(body.ticker ?? "").trim().toUpperCase();
  const direction = body.direction === "short" ? "short" : body.direction === "long" ? "long" : null;
  if (!ticker || !direction) return jsonError("Ticker und Richtung sind erforderlich.", 400);

  const key = ownerKey(identity);
  const baseline = activeBaseline(await listBaselines(key));
  const closed = await closedTradeCount(key);
  const pitchHz = num(body.pitch_hz);
  const voiceUsable = pitchHz != null && pitchHz > 0;
  const deviation = voiceUsable
    ? (num(body.pitch_deviation_pct) ?? pitchDeviationPct(pitchHz, baseline.voice.pitchHz))
    : null;
  const ampel = computeAmpel(
    {
      hrBpm: num(body.hr_bpm),
      rmssdMs: num(body.rmssd_ms),
      sdnnMs: num(body.sdnn_ms),
      signalQuality: str(body.signal_quality),
      pitchDeviationPct: deviation,
      voicedRatio: voiceUsable ? num(body.voiced_ratio) : null,
      pauseRatio: voiceUsable ? num(body.pause_ratio) : null,
      speakingPace: voiceUsable ? num(body.speaking_pace) : null,
      reactionMedianMs: num(body.reaction_median_ms),
      reactionSdMs: num(body.reaction_sd_ms),
      nogoErrors: num(body.nogo_errors),
      caffeine: boolOrNull(body.caffeine),
      sleepQuality: num(body.sleep_quality),
      calmFocus: num(body.calm_focus),
    },
    baseline,
    closed,
  );

  const id = crypto.randomUUID();
  await sql(
    `insert into checkins (
      id, owner_key, status, ticker, direction, setup_type, caffeine, sleep_quality, calm_focus, rationale,
      ppg_skipped, ppg_manual, hr_bpm, rmssd_ms, sdnn_ms, signal_quality, ppg_duration_s,
      voice_skipped, pitch_hz, pitch_deviation_pct, voiced_ratio, pause_count, pause_ratio, speaking_pace, voice_duration_s,
      reaction_skipped, reaction_median_ms, reaction_sd_ms, nogo_errors, go_misses, trial_count,
      ampel, ampel_phase, ampel_breakdown
    ) values (
      $1,$2,'open',$3,$4,$5,$6,$7,$8,$9,
      $10,$11,$12,$13,$14,$15,$16,
      $17,$18,$19,$20,$21,$22,$23,$24,
      $25,$26,$27,$28,$29,$30,
      $31,$32,$33
    )`,
    [
      id,
      key,
      ticker,
      direction,
      str(body.setup_type),
      boolOrNull(body.caffeine),
      num(body.sleep_quality),
      num(body.calm_focus),
      str(body.rationale),
      Boolean(body.ppg_skipped),
      Boolean(body.ppg_manual),
      num(body.hr_bpm),
      num(body.rmssd_ms),
      num(body.sdnn_ms),
      str(body.signal_quality),
      num(body.ppg_duration_s),
      Boolean(body.voice_skipped) || !voiceUsable,
      voiceUsable ? pitchHz : null,
      deviation,
      voiceUsable ? num(body.voiced_ratio) : null,
      voiceUsable ? num(body.pause_count) : null,
      voiceUsable ? num(body.pause_ratio) : null,
      voiceUsable ? num(body.speaking_pace) : null,
      num(body.voice_duration_s),
      Boolean(body.reaction_skipped),
      num(body.reaction_median_ms),
      num(body.reaction_sd_ms),
      num(body.nogo_errors),
      num(body.go_misses),
      num(body.trial_count),
      ampel.color,
      ampel.phase,
      JSON.stringify(ampel),
    ],
  );
  const items = await listCheckins(key);
  return json({ item: items.find((r) => r.id === id), ampel }, 201);
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function str(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s ? s : null;
}

function boolOrNull(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  return null;
}
