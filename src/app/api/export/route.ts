import { ownerKey, requireViewer } from "@/lib/auth";
import { activeBaseline } from "@/lib/baseline";
import { getSettings, listBaselines, listCheckins } from "@/lib/records";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const key = ownerKey(identity);
  const [checkins, baselines, settings] = await Promise.all([
    listCheckins(key),
    listBaselines(key),
    getSettings(key),
  ]);
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "json";
  if (format === "json") {
    return new Response(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          settings,
          baseline: activeBaseline(baselines),
          baselines,
          checkins,
        },
        null,
        2,
      ),
      {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": 'attachment; filename="pre-trade-check.json"',
          "cache-control": "private, no-store",
        },
      },
    );
  }

  const headers = [
    "id",
    "created_at",
    "status",
    "ticker",
    "direction",
    "setup_type",
    "caffeine",
    "sleep_quality",
    "calm_focus",
    "rationale",
    "hr_bpm",
    "rmssd_ms",
    "sdnn_ms",
    "signal_quality",
    "pitch_hz",
    "pitch_deviation_pct",
    "voiced_ratio",
    "pause_count",
    "pause_ratio",
    "speaking_pace",
    "reaction_median_ms",
    "reaction_sd_ms",
    "nogo_errors",
    "ampel",
    "ampel_phase",
    "outcome",
    "r_multiple",
    "pnl",
    "rule_adherence",
    "tags",
    "reflection",
    "closed_at",
  ];
  const lines = [headers.join(";")];
  for (const row of checkins) {
    lines.push(
      headers
        .map((h) => csvCell((row as unknown as Record<string, unknown>)[h]))
        .join(";"),
    );
  }
  const csv = `\uFEFF${lines.join("\n")}`;
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="pre-trade-check.csv"',
      "cache-control": "private, no-store",
    },
  });
}

function csvCell(value: unknown): string {
  if (value == null) return "";
  const raw = Array.isArray(value) ? value.join("|") : String(value);
  if (/[;"\n]/.test(raw)) return `"${raw.replaceAll('"', '""')}"`;
  return raw;
}
