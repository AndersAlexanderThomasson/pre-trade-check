"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { ActiveBaseline, CheckinRow } from "@/lib/types";
import { AMPEL_LABEL } from "@/lib/types";

type Dash = {
  checkins: CheckinRow[];
  baseline: ActiveBaseline;
  closedCount: number;
  openCount: number;
};

export default function HomePage() {
  const [data, setData] = useState<Dash | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Dash>("/api/dashboard")
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  const last = data?.checkins[0];
  const baselineReady =
    (data?.baseline.ppg.count ?? 0) + (data?.baseline.voice.count ?? 0) + (data?.baseline.reaction.count ?? 0) > 0;

  return (
    <>
      <h1>Pre-Trade Check</h1>
      <p className="lead">
        In unter 60 Sekunden messen, ob Puls, Stimme und Impulskontrolle zu deinem ruhigen Ausgangszustand passen.
      </p>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <div className="stats">
          <div className="stat"><span>Offen</span><strong>{data?.openCount ?? "–"}</strong></div>
          <div className="stat"><span>Abgeschlossen</span><strong>{data?.closedCount ?? "–"}</strong></div>
          <div className="stat"><span>Phase</span><strong>{(data?.closedCount ?? 0) >= 20 ? "Kalibriert" : "Lernphase"}</strong></div>
        </div>
        <div style={{ marginTop: 14 }}>
          <Link href="/check-in" className="btn primary">Check-in starten</Link>
        </div>
      </div>
      <div className="card">
        <h2>Aktive Baseline</h2>
        {!baselineReady ? (
          <p className="muted">Noch keine Ruhemessung. Kalibriere zuerst Puls, Stimme und Reaktion.</p>
        ) : (
          <div className="stats">
            <div className="stat"><span>Puls</span><strong>{formatNumber(data?.baseline.ppg.hrBpm)} BPM</strong></div>
            <div className="stat"><span>RMSSD</span><strong>{formatNumber(data?.baseline.ppg.rmssdMs)} ms</strong></div>
            <div className="stat"><span>Stimme</span><strong>{formatNumber(data?.baseline.voice.pitchHz, 0)} Hz</strong></div>
            <div className="stat"><span>Reaktion</span><strong>{formatNumber(data?.baseline.reaction.medianMs)} ms</strong></div>
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <Link href="/baseline" className="btn ghost">Baseline kalibrieren</Link>
        </div>
      </div>
      {last && (
        <div className="card">
          <h2>Letzter Check-in</h2>
          <div className="list-item">
            <div>
              <strong>{last.ticker}</strong> · {last.direction === "long" ? "Long" : "Short"}
              <div className="muted">{formatDateTime(last.created_at)}</div>
            </div>
            {last.ampel && <span className={`badge ${last.ampel}`}>{AMPEL_LABEL[last.ampel]}</span>}
          </div>
        </div>
      )}
    </>
  );
}
