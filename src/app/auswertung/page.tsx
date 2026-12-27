"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatPct, formatR } from "@/lib/format";
import { SAMPLE_BASELINE, SAMPLE_CHECKINS } from "@/lib/sample-data";
import { detectPatterns, groupedStats, overallStats } from "@/lib/stats";
import type { ActiveBaseline, CheckinRow, GroupStats, Pattern } from "@/lib/types";

type Dash = {
  checkins: CheckinRow[];
  baseline: ActiveBaseline;
  closedCount: number;
};

function GroupTable({ title, rows }: { title: string; rows: GroupStats[] }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <table>
        <thead>
          <tr><th>Gruppe</th><th>n</th><th>Winrate</th><th>Ø R</th><th>Regel</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>{row.label}</td>
              <td>{row.n}</td>
              <td>{formatPct(row.winrate)}</td>
              <td>{row.avgR == null ? "–" : formatR(row.avgR)}</td>
              <td>{formatPct(row.ruleRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AuswertungPage() {
  const [data, setData] = useState<Dash | null>(null);
  const [sample, setSample] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Dash>("/api/dashboard")
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  const view = useMemo(() => {
    const checkins = sample ? SAMPLE_CHECKINS : data?.checkins ?? [];
    const baseline = sample ? SAMPLE_BASELINE : data?.baseline ?? SAMPLE_BASELINE;
    return {
      checkins,
      baseline,
      overall: overallStats(checkins),
      groups: groupedStats(checkins, baseline),
      patterns: detectPatterns(checkins, baseline),
      closedCount: checkins.filter((c) => c.status === "closed").length,
    };
  }, [data, sample]);

  return (
    <>
      <h1>Auswertung & Muster</h1>
      <p className="lead">Winrate, R-Multiple und Regeltreue nach Ampel und Pre-Trade-Signalen.</p>
      {error && <div className="error">{error}</div>}
      {sample && <div className="warn">Beispieldaten sind nur zur Ansicht. Sie werden nicht in deine Datenbank geschrieben.</div>}
      <div className="card">
        <div className="stats">
          <div className="stat"><span>Abgeschlossen</span><strong>{view.closedCount}</strong></div>
          <div className="stat"><span>Winrate</span><strong>{formatPct(view.overall.winrate)}</strong></div>
          <div className="stat"><span>Ø R</span><strong>{view.overall.avgR == null ? "–" : formatR(view.overall.avgR)}</strong></div>
        </div>
        <label className="row" style={{ marginTop: 12, alignItems: "center" }}>
          <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} style={{ width: 20, minHeight: 20 }} />
          Beispieldaten anzeigen
        </label>
      </div>
      <GroupTable title="Nach Pre-Trade-Ampel" rows={view.groups.byAmpel} />
      <GroupTable title="HRV vs. Baseline" rows={view.groups.hrv} />
      <GroupTable title="Puls vs. Baseline" rows={view.groups.pulse} />
      <GroupTable title="Stimm-Abweichung" rows={view.groups.voice} />
      <GroupTable title="Impuls / Reaktion" rows={view.groups.reaction} />
      <GroupTable title="Koffein" rows={view.groups.caffeine} />
      <GroupTable title="Schlaf" rows={view.groups.sleep} />
      <div className="card">
        <h2>Deine erkannten Muster</h2>
        {!sample && view.closedCount < 5 ? (
          <p className="muted">Noch zu wenig abgeschlossene Trades. Ab 5 Ergebnissen erscheinen hier nur Muster, die in deinen Daten sichtbar sind.</p>
        ) : view.patterns.length === 0 ? (
          <p className="muted">In den vorliegenden Daten zeigt sich noch kein belastbares Muster.</p>
        ) : (
          view.patterns.map((p: Pattern) => (
            <div className="list-item" key={p.title}>
              <div>
                <strong>{p.title}</strong>
                <div className="muted">{p.detail}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
