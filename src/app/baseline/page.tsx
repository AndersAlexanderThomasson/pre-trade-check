"use client";

import { useEffect, useState } from "react";
import { PpgCapture } from "@/components/PpgCapture";
import { ReactionTest } from "@/components/ReactionTest";
import { VoiceCapture } from "@/components/VoiceCapture";
import { api } from "@/lib/client";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { PpgResult } from "@/lib/ppg";
import type { ReactionMetrics } from "@/lib/reaction";
import type { ActiveBaseline, BaselineRow, SettingsRow } from "@/lib/types";
import type { VoiceMetrics } from "@/lib/voice";

export default function BaselinePage() {
  const [items, setItems] = useState<BaselineRow[]>([]);
  const [active, setActive] = useState<ActiveBaseline | null>(null);
  const [settings, setSettings] = useState<SettingsRow>({ ppg_duration_s: 45, voice_duration_s: 20 });
  const [mode, setMode] = useState<"ppg" | "voice" | "reaction" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const [base, set] = await Promise.all([
      api<{ items: BaselineRow[]; active: ActiveBaseline }>("/api/baselines"),
      api<SettingsRow>("/api/settings"),
    ]);
    setItems(base.items);
    setActive(base.active);
    setSettings(set);
  }

  useEffect(() => {
    reload().catch((err: Error) => setError(err.message));
  }, []);

  async function save(body: Record<string, unknown>) {
    setError(null);
    try {
      const res = await api<{ items: BaselineRow[]; active: ActiveBaseline }>("/api/baselines", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setItems(res.items);
      setActive(res.active);
      setMode(null);
      setMessage("Ruhemessung gespeichert.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    }
  }

  return (
    <>
      <h1>Baseline-Kalibrierung</h1>
      <p className="lead">
        Miss dich in Ruhe, ohne offenen Trade. Die App vergleicht spätere Check-ins mit diesen Werten.
      </p>
      {message && <div className="okbox">{message}</div>}
      {error && <div className="error">{error}</div>}
      <div className="card">
        <h2>Aktive Werte</h2>
        <div className="stats">
          <div className="stat"><span>Puls</span><strong>{formatNumber(active?.ppg.hrBpm)} BPM</strong></div>
          <div className="stat"><span>RMSSD</span><strong>{formatNumber(active?.ppg.rmssdMs)} ms</strong></div>
          <div className="stat"><span>SDNN</span><strong>{formatNumber(active?.ppg.sdnnMs)} ms</strong></div>
          <div className="stat"><span>Stimme</span><strong>{formatNumber(active?.voice.pitchHz, 1)} Hz</strong></div>
          <div className="stat"><span>Pausen</span><strong>{active?.voice.pauseRatio == null ? "–" : `${Math.round(active.voice.pauseRatio * 100)} %`}</strong></div>
          <div className="stat"><span>Reaktion</span><strong>{formatNumber(active?.reaction.medianMs)} ms</strong></div>
        </div>
        <p className="hint" style={{ marginTop: 10 }}>
          Aktiv ist der Median der letzten brauchbaren Ruhemessungen. Du kannst jederzeit neue hinzufügen.
        </p>
      </div>
      <div className="card">
        <h2>Messdauer</h2>
        <label className="field">PPG-Dauer (30–60 s)
          <input
            type="number"
            min={30}
            max={60}
            value={settings.ppg_duration_s}
            onChange={(e) => setSettings({ ...settings, ppg_duration_s: Number(e.target.value) })}
          />
        </label>
        <label className="field">Sprach-Check (10–25 s)
          <input
            type="number"
            min={10}
            max={25}
            value={settings.voice_duration_s}
            onChange={(e) => setSettings({ ...settings, voice_duration_s: Number(e.target.value) })}
          />
        </label>
        <button
          className="btn ghost"
          onClick={() =>
            api<SettingsRow>("/api/settings", { method: "PUT", body: JSON.stringify(settings) })
              .then(setSettings)
              .catch((err: Error) => setError(err.message))
          }
        >
          Dauer speichern
        </button>
      </div>
      {!mode && (
        <div className="card">
          <h2>Neue Ruhemessung</h2>
          <div className="row">
            <button className="btn primary" onClick={() => setMode("ppg")}>Finger-PPG</button>
            <button className="btn primary" onClick={() => setMode("voice")}>Stimme</button>
            <button className="btn primary" onClick={() => setMode("reaction")}>Reaktion</button>
          </div>
        </div>
      )}
      {mode === "ppg" && (
        <PpgCapture
          durationS={settings.ppg_duration_s}
          onSkip={() => setMode(null)}
          onManual={(hr, rmssd, sdnn) =>
            save({ kind: "ppg", hr_bpm: hr, rmssd_ms: rmssd, sdnn_ms: sdnn, signal_quality: "medium", duration_s: 0 })
          }
          onDone={(result: PpgResult) =>
            save({
              kind: "ppg",
              hr_bpm: result.hrBpm,
              rmssd_ms: result.rmssdMs,
              sdnn_ms: result.sdnnMs,
              signal_quality: result.quality,
              duration_s: result.durationS,
            })
          }
        />
      )}
      {mode === "voice" && (
        <VoiceCapture
          durationS={settings.voice_duration_s}
          baselinePitch={active?.voice.pitchHz ?? null}
          onSkip={() => setMode(null)}
          onDone={(metrics: VoiceMetrics | null) => {
            if (!metrics) {
              setError("Keine auswertbare Stimmaufnahme. Bitte erneut versuchen.");
              return;
            }
            void save({
              kind: "voice",
              pitch_hz: metrics.pitchHz,
              voiced_ratio: metrics.voicedRatio,
              pause_ratio: metrics.pauseRatio,
              pause_count: metrics.pauseCount,
              speaking_pace: metrics.speakingPace,
              duration_s: metrics.durationS,
            });
          }}
        />
      )}
      {mode === "reaction" && (
        <ReactionTest
          onSkip={() => setMode(null)}
          onDone={(metrics: ReactionMetrics) => {
            if (metrics.medianMs < 120) {
              setError("Reaktionszeit unplausibel. Bitte den Test wiederholen.");
              return;
            }
            void save({
              kind: "reaction",
              reaction_median_ms: metrics.medianMs,
              reaction_sd_ms: metrics.sdMs,
              nogo_errors: metrics.nogoErrors,
              duration_s: 10,
            });
          }}
        />
      )}
      <div className="card">
        <h2>Verlauf</h2>
        {items.length === 0 && <p className="muted">Noch keine Baseline gespeichert.</p>}
        {items.map((item) => (
          <div className="list-item" key={item.id}>
            <div>
              <strong>{item.kind === "ppg" ? "PPG" : item.kind === "voice" ? "Stimme" : "Reaktion"}</strong>
              <div className="muted">{formatDateTime(item.created_at)}</div>
            </div>
            <div className="muted">
              {item.kind === "ppg" && `${formatNumber(item.hr_bpm)} BPM · ${formatNumber(item.rmssd_ms)} ms`}
              {item.kind === "voice" && ((item.pitch_hz ?? 0) > 0 ? `${formatNumber(item.pitch_hz, 1)} Hz` : "unbrauchbar")}
              {item.kind === "reaction" && ((item.reaction_median_ms ?? 0) >= 120 ? `${formatNumber(item.reaction_median_ms)} ms` : "unbrauchbar")}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
