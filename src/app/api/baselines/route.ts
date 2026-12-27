import { json, jsonError, ownerKey, requireViewer } from "@/lib/auth";
import { activeBaseline } from "@/lib/baseline";
import { sql } from "@/lib/db";
import { listBaselines } from "@/lib/records";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const rows = await listBaselines(ownerKey(identity));
  return json({ items: rows, active: activeBaseline(rows) });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || (body.kind !== "ppg" && body.kind !== "voice" && body.kind !== "reaction")) {
    return jsonError("Ungültige Baseline", 400);
  }
  if (body.kind === "ppg" && body.signal_quality === "poor" && body.force !== true) {
    return jsonError("Signalqualität zu schlecht. Bitte Messung wiederholen.", 422);
  }
  if (body.kind === "voice" && !(Number(body.pitch_hz) > 0)) {
    return jsonError("Keine auswertbare Stimmaufnahme. Bitte Messung wiederholen.", 422);
  }
  if (body.kind === "reaction" && !(Number(body.reaction_median_ms) >= 120)) {
    return jsonError("Reaktionszeit unplausibel. Bitte Test wiederholen.", 422);
  }
  const id = crypto.randomUUID();
  await sql(
    `insert into baselines (
      id, owner_key, kind, hr_bpm, rmssd_ms, sdnn_ms, signal_quality,
      pitch_hz, voiced_ratio, pause_ratio, pause_count, speaking_pace,
      reaction_median_ms, reaction_sd_ms, nogo_errors, duration_s
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      id,
      ownerKey(identity),
      body.kind,
      num(body.hr_bpm),
      num(body.rmssd_ms),
      num(body.sdnn_ms),
      body.signal_quality ?? null,
      num(body.pitch_hz),
      num(body.voiced_ratio),
      num(body.pause_ratio),
      num(body.pause_count),
      num(body.speaking_pace),
      num(body.reaction_median_ms),
      num(body.reaction_sd_ms),
      num(body.nogo_errors),
      num(body.duration_s),
    ],
  );
  const rows = await listBaselines(ownerKey(identity));
  return json({ id, items: rows, active: activeBaseline(rows) }, 201);
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
