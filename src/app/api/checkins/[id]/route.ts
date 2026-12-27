import { json, jsonError, ownerKey, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { listCheckins, mapCheckin } from "@/lib/records";
import { TRADE_TAGS } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  const rows = await sql<Record<string, unknown>>(
    "select * from checkins where owner_key = $1 and id = $2",
    [ownerKey(identity), id],
  );
  if (!rows[0]) return jsonError("Check-in nicht gefunden", 404);
  return json({ item: mapCheckin(rows[0]) });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Ungültige Daten", 400);
  const outcome = body.outcome;
  if (outcome !== "win" && outcome !== "loss" && outcome !== "breakeven") {
    return jsonError("Ergebnis fehlt", 400);
  }
  const adherence = body.rule_adherence;
  if (adherence !== "yes" && adherence !== "partial" && adherence !== "no") {
    return jsonError("Regeltreue fehlt", 400);
  }
  const rMultiple = Number(body.r_multiple);
  if (!Number.isFinite(rMultiple)) return jsonError("R-Multiple fehlt", 400);
  const tags = Array.isArray(body.tags)
    ? body.tags.map(String).filter((t) => (TRADE_TAGS as readonly string[]).includes(t))
    : [];
  const pnl = body.pnl == null || body.pnl === "" ? null : Number(body.pnl);
  const key = ownerKey(identity);
  const existing = await sql<{ id: string }>(
    "select id from checkins where owner_key = $1 and id = $2",
    [key, id],
  );
  if (!existing[0]) return jsonError("Check-in nicht gefunden", 404);
  await sql(
    `update checkins set
      status = 'closed',
      outcome = $3,
      r_multiple = $4,
      pnl = $5,
      rule_adherence = $6,
      tags = $7::jsonb,
      reflection = $8,
      closed_at = now()
     where owner_key = $1 and id = $2`,
    [
      key,
      id,
      outcome,
      rMultiple,
      pnl != null && Number.isFinite(pnl) ? pnl : null,
      adherence,
      JSON.stringify(tags),
      body.reflection == null ? null : String(body.reflection),
    ],
  );
  const items = await listCheckins(key);
  return json({ item: items.find((r) => r.id === id) });
}
