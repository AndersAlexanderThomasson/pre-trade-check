"use client";

import { useEffect, useMemo, useState } from "react";
import { api, exportJournal } from "@/lib/client";
import { formatDateTime, formatR } from "@/lib/format";
import { AMPEL_LABEL, TRADE_TAGS, type CheckinRow } from "@/lib/types";

export default function JournalPage() {
  const [items, setItems] = useState<CheckinRow[]>([]);
  const [status, setStatus] = useState<"all" | "open" | "closed">("all");
  const [ticker, setTicker] = useState("");
  const [ampel, setAmpel] = useState<"all" | "green" | "yellow" | "red">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<"win" | "loss" | "breakeven">("win");
  const [rMultiple, setRMultiple] = useState("1.0");
  const [pnl, setPnl] = useState("");
  const [rule, setRule] = useState<"yes" | "partial" | "no">("yes");
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");

  async function reload() {
    const res = await api<{ items: CheckinRow[] }>("/api/checkins");
    setItems(res.items);
  }

  useEffect(() => {
    reload().catch((err: Error) => setError(err.message));
  }, []);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (status !== "all" && item.status !== status) return false;
      if (ticker && item.ticker !== ticker.toUpperCase()) return false;
      if (ampel !== "all" && item.ampel !== ampel) return false;
      return true;
    });
  }, [items, status, ticker, ampel]);

  const tickers = [...new Set(items.map((i) => i.ticker))];

  async function saveOutcome(id: string) {
    setError(null);
    try {
      await api(`/api/checkins/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          outcome,
          r_multiple: Number(rMultiple.replace(",", ".")),
          pnl: pnl === "" ? null : Number(pnl.replace(",", ".")),
          rule_adherence: rule,
          tags,
          reflection: note,
        }),
      });
      setOpenId(null);
      setNote("");
      setTags([]);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    }
  }

  return (
    <>
      <h1>Trade-Journal</h1>
      <p className="lead">Offene Check-ins nachtragen und das gesamte Datenset exportieren.</p>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <div className="chips">
          <button className={`chip ${status === "all" ? "active" : ""}`} onClick={() => setStatus("all")}>Alle</button>
          <button className={`chip ${status === "open" ? "active" : ""}`} onClick={() => setStatus("open")}>Offen</button>
          <button className={`chip ${status === "closed" ? "active" : ""}`} onClick={() => setStatus("closed")}>Abgeschlossen</button>
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          <button className={`chip ${ampel === "all" ? "active" : ""}`} onClick={() => setAmpel("all")}>Ampel alle</button>
          <button className={`chip ${ampel === "green" ? "active" : ""}`} onClick={() => setAmpel("green")}>Grün</button>
          <button className={`chip ${ampel === "yellow" ? "active" : ""}`} onClick={() => setAmpel("yellow")}>Gelb</button>
          <button className={`chip ${ampel === "red" ? "active" : ""}`} onClick={() => setAmpel("red")}>Rot</button>
        </div>
        <label className="field" style={{ marginTop: 12 }}>Ticker
          <input value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="Filter" />
        </label>
        <div className="chips">
          {tickers.map((t) => (
            <button key={t} className={`chip ${ticker.toUpperCase() === t ? "active" : ""}`} onClick={() => setTicker(t)}>{t}</button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ghost" onClick={() => exportJournal("csv").catch((err: Error) => setError(err.message))}>CSV exportieren</button>
          <button className="btn ghost" onClick={() => exportJournal("json").catch((err: Error) => setError(err.message))}>JSON exportieren</button>
        </div>
      </div>
      {filtered.length === 0 && <div className="card"><p className="muted">Keine Check-ins für diesen Filter.</p></div>}
      {filtered.map((item) => (
        <div className="card" key={item.id}>
          <div className="list-item">
            <div>
              <strong>{item.ticker}</strong> · {item.direction === "long" ? "Long" : "Short"} · {item.setup_type}
              <div className="muted">{formatDateTime(item.created_at)}</div>
            </div>
            <div className="row">
              {item.ampel && <span className={`badge ${item.ampel}`}>{AMPEL_LABEL[item.ampel]}</span>}
              <span className="badge open">{item.status === "open" ? "Offen" : "Abgeschlossen"}</span>
            </div>
          </div>
          {item.rationale && <p className="hint">{item.rationale}</p>}
          {item.status === "closed" && (
            <p>
              {item.outcome === "win" ? "Gewinn" : item.outcome === "loss" ? "Verlust" : "Breakeven"} · {formatR(item.r_multiple)}
              {item.rule_adherence ? ` · Regel ${item.rule_adherence === "yes" ? "Ja" : item.rule_adherence === "partial" ? "Teilweise" : "Nein"}` : ""}
            </p>
          )}
          {item.status === "open" && openId !== item.id && (
            <button className="btn primary" onClick={() => setOpenId(item.id)}>Ergebnis nachtragen</button>
          )}
          {item.status === "open" && openId === item.id && (
            <>
              <p className="muted">Ergebnis</p>
              <div className="chips" style={{ margin: "8px 0" }}>
                <button className={`choice ${outcome === "win" ? "active" : ""}`} onClick={() => setOutcome("win")}>Gewinn</button>
                <button className={`choice ${outcome === "loss" ? "active" : ""}`} onClick={() => setOutcome("loss")}>Verlust</button>
                <button className={`choice ${outcome === "breakeven" ? "active" : ""}`} onClick={() => setOutcome("breakeven")}>Breakeven</button>
              </div>
              <label className="field">R-Multiple<input value={rMultiple} onChange={(e) => setRMultiple(e.target.value)} /></label>
              <label className="field">PnL optional<input value={pnl} onChange={(e) => setPnl(e.target.value)} /></label>
              <p className="muted">Regeltreue</p>
              <div className="chips" style={{ margin: "8px 0" }}>
                <button className={`choice ${rule === "yes" ? "active" : ""}`} onClick={() => setRule("yes")}>Ja</button>
                <button className={`choice ${rule === "partial" ? "active" : ""}`} onClick={() => setRule("partial")}>Teilweise</button>
                <button className={`choice ${rule === "no" ? "active" : ""}`} onClick={() => setRule("no")}>Nein</button>
              </div>
              <p className="muted" style={{ marginTop: 12 }}>Tags</p>
              <div className="chips" style={{ margin: "8px 0" }}>
                {TRADE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    className={`chip ${tags.includes(tag) ? "active" : ""}`}
                    onClick={() => setTags(tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag])}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <label className="field" style={{ marginTop: 12 }}>Reflexion
                <textarea value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <button className="btn primary" onClick={() => saveOutcome(item.id)}>Ergebnis speichern</button>
            </>
          )}
        </div>
      ))}
    </>
  );
}
