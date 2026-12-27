import { json, jsonError, ownerKey, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getSettings } from "@/lib/records";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  return json(await getSettings(ownerKey(identity)));
}

export async function PUT(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as
    | { ppg_duration_s?: number; voice_duration_s?: number }
    | null;
  if (!body) return jsonError("Ungültige Daten", 400);
  const ppg = Math.min(60, Math.max(30, Math.round(Number(body.ppg_duration_s ?? 45))));
  const voice = Math.min(25, Math.max(10, Math.round(Number(body.voice_duration_s ?? 20))));
  const key = ownerKey(identity);
  await sql(
    `insert into settings (owner_key, ppg_duration_s, voice_duration_s, updated_at)
     values ($1, $2, $3, now())
     on conflict (owner_key) do update set ppg_duration_s = $2, voice_duration_s = $3, updated_at = now()`,
    [key, ppg, voice],
  );
  return json({ ppg_duration_s: ppg, voice_duration_s: voice });
}
