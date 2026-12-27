import { AMPEL_LABEL, type AmpelResult } from "@/lib/types";

export function AmpelView({ ampel }: { ampel: AmpelResult }) {
  return (
    <div className="card">
      <div className="ampel">
        <div className={`lamp ${ampel.color}`} />
        <div>
          <h2>Pre-Trade-Ampel: {AMPEL_LABEL[ampel.color]}</h2>
          <p className="muted">
            {ampel.phase === "learning"
              ? `Lernphase · ${ampel.closedTrades} von 20 abgeschlossenen Trades`
              : `Kalibriert · ${ampel.closedTrades} abgeschlossene Trades`}
          </p>
        </div>
      </div>
      <p style={{ margin: "12px 0" }}>{ampel.summary}</p>
      <div>
        {ampel.signals.map((s) => (
          <div className="list-item" key={s.key}>
            <div>
              <strong>{s.label}</strong>
              <div className="muted">{s.detail}</div>
            </div>
            <span className={`badge ${s.level === "ok" || s.level === "missing" ? "" : s.level}`}>
              {s.level === "ok" ? "OK" : s.level === "missing" ? "offen" : AMPEL_LABEL[s.level]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
