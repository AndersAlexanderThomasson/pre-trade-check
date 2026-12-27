import { json, ownerKey, requireViewer } from "@/lib/auth";
import { activeBaseline } from "@/lib/baseline";
import { listBaselines, listCheckins } from "@/lib/records";
import { detectPatterns, groupedStats, overallStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const key = ownerKey(identity);
  const [checkins, baselines] = await Promise.all([listCheckins(key), listBaselines(key)]);
  const baseline = activeBaseline(baselines);
  return json({
    checkins,
    baseline,
    overall: overallStats(checkins),
    groups: groupedStats(checkins, baseline),
    patterns: detectPatterns(checkins, baseline),
    closedCount: checkins.filter((c) => c.status === "closed").length,
    openCount: checkins.filter((c) => c.status === "open").length,
  });
}
