"use client";

import { useEffect, useMemo, useState } from "react";
import { AmpelView } from "@/components/AmpelView";
import { PpgCapture } from "@/components/PpgCapture";
import { ReactionTest } from "@/components/ReactionTest";
import { VoiceCapture } from "@/components/VoiceCapture";
import { computeAmpel } from "@/lib/ampel";
import { api } from "@/lib/client";
import type { PpgResult } from "@/lib/ppg";
import type { ReactionMetrics } from "@/lib/reaction";
import { SETUP_TYPES, type ActiveBaseline, type AmpelResult, type CheckinRow, type SettingsRow } from "@/lib/types";
import { pitchDeviationPct, type VoiceMetrics } from "@/lib/voice";

type Step = 1 | 2 | 3 | 4 | 5;

export default function CheckinPage() {
  const [step, setStep] = useState<Step>(1);
  const [settings, setSettings] = useState<SettingsRow>({ ppg_duration_s: 45, voice_duration_s: 20 });
  const [baseline, setBaseline] = useState<ActiveBaseline | null>(null);
  const [closedCount, setClosedCount] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<CheckinRow | null>(null);
  const [ampel, setAmpel] = useState<AmpelResult | null>(null);

  const [ppg, setPpg] = useState<{
    skipped: boolean;
    manual: boolean;
    hr: number | null;
    rmssd: number | null;
    sdnn: number | null;
    quality: string | null;
    duration: number | null;
  }>({ skipped: false, manual: false, hr: null, rmssd: null, sdnn: null, quality: null, duration: null });
  const [voice, setVoice] = useState<{ skipped: boolean; metrics: VoiceMetrics | null; rationale: string }>({
    skipped: false,
    metrics: null,
    rationale: "",
  });
  const [reaction, setReaction] = useState<{ skipped: boolean; metrics: ReactionMetrics | null }>({
    skipped: false,
    metrics: null,
  });
  const [ticker, setTicker] = useState("");
  const [direction, setDirection] = useState<"long" | "short">("long");
  const [setup, setSetup] = useState("Pullback");
  const [caffeine, setCaffeine] = useState<boolean | null>(null);
  const [sleep, setSleep] = useState<number | null>(null);
  const [calm, setCalm] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([
      api<SettingsRow>("/api/settings"),
      api<{ active: ActiveBaseline }>("/api/baselines"),
      api<{ items: CheckinRow[]; recentTickers: string[] }>("/api/checkins"),
      api<{ closedCount: number }>("/api/dashboard"),
    ])
      .then(([set, base, checks, dash]) => {
        setSettings(set);
        setBaseline(base.active);
        setRecent(checks.recentTickers);
        setClosedCount(dash.closedCount);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  const preview = useMemo(() => {
    if (!baseline) return null;
    return computeAmpel(
      {
        hrBpm: ppg.hr,
        rmssdMs: ppg.rmssd,
        sdnnMs: ppg.sdnn,
        signalQuality: ppg.quality,
        pitchDeviationPct: pitchDeviationPct(voice.metrics?.pitchHz ?? null, baseline.voice.pitchHz),
        voicedRatio: voice.metrics?.voicedRatio ?? null,
        pauseRatio: voice.metrics?.pauseRatio ?? null,
        speakingPace: voice.metrics?.speakingPace ?? null,
        reactionMedianMs: reaction.metrics?.medianMs ?? null,
        reactionSdMs: reaction.metrics?.sdMs ?? null,
        nogoErrors: reaction.metrics?.nogoErrors ?? null,
        caffeine,
        sleepQuality: sleep,
        calmFocus: calm,
      },
      baseline,
      closedCount,
    );
  }, [baseline, ppg, voice, reaction, caffeine, sleep, calm, closedCount]);

  async function save() {
    setError(null);
    try {
      const res = await api<{ item: CheckinRow; ampel: AmpelResult }>("/api/checkins", {
        method: "POST",
        body: JSON.stringify({
          ticker,
          direction,
          setup_type: setup,
          caffeine,
          sleep_quality: sleep,
          calm_focus: calm,
          rationale: voice.rationale,
          ppg_skipped: ppg.skipped,
          ppg_manual: ppg.manual,
          hr_bpm: ppg.hr,
          rmssd_ms: ppg.rmssd,
          sdnn_ms: ppg.sdnn,
          signal_quality: ppg.quality,
          ppg_duration_s: ppg.duration,
          voice_skipped: voice.skipped,
          pitch_hz: voice.metrics?.pitchHz ?? null,
          voiced_ratio: voice.metrics?.voicedRatio ?? null,
          pause_count: voice.metrics?.pauseCount ?? null,
          pause_ratio: voice.metrics?.pauseRatio ?? null,
          speaking_pace: voice.metrics?.speakingPace ?? null,
          voice_duration_s: voice.metrics?.durationS ?? null,
          reaction_skipped: reaction.skipped,
          reaction_median_ms: reaction.metrics?.medianMs ?? null,
          reaction_sd_ms: reaction.metrics?.sdMs ?? null,
          nogo_errors: reaction.metrics?.nogoErrors ?? null,
          go_misses: reaction.metrics?.goMisses ?? null,
          trial_count: reaction.metrics?.trialCount ?? null,
        }),
      });
      setSaved(res.item);
      setAmpel(res.ampel);
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    }
  }

  return (
    <>
      <h1>Pre-Trade Check-in</h1>
      <p className="lead">Vier kurze Schritte, danach die Ampel. Ziel: unter 60 Sekunden im Alltag, hier mit etwas Puffer für die Messung.</p>
      <div className="steps">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={step >= n ? "on" : ""} />
        ))}
      </div>
      {error && <div className="error">{error}</div>}
      {step === 1 && (
        <PpgCapture
          durationS={settings.ppg_duration_s}
          onSkip={() => {
            setPpg({ skipped: true, manual: false, hr: null, rmssd: null, sdnn: null, quality: null, duration: null });
            setStep(2);
          }}
          onManual={(hr, rmssd, sdnn) => {
            setPpg({ skipped: false, manual: true, hr, rmssd: rmssd || null, sdnn: sdnn || null, quality: "medium", duration: 0 });
            setStep(2);
          }}
          onDone={(result: PpgResult) => {
            setPpg({
              skipped: false,
              manual: false,
              hr: result.hrBpm,
              rmssd: result.rmssdMs,
              sdnn: result.sdnnMs,
              quality: result.quality,
              duration: result.durationS,
            });
            setStep(2);
          }}
        />
      )}
      {step === 2 && (
        <VoiceCapture
          durationS={settings.voice_duration_s}
          baselinePitch={baseline?.voice.pitchHz ?? null}
          onSkip={() => {
            setVoice({ skipped: true, metrics: null, rationale: voice.rationale });
            setStep(3);
          }}
          onDone={(metrics, transcript) => {
            setVoice({ skipped: metrics == null, metrics, rationale: transcript });
            setStep(3);
          }}
        />
      )}
      {step === 3 && (
        <ReactionTest
          onSkip={() => {
            setReaction({ skipped: true, metrics: null });
            setStep(4);
          }}
          onDone={(metrics) => {
            if (metrics.medianMs < 120) {
              setError("Reaktionszeit unplausibel. Bitte den Test wiederholen.");
              return;
            }
            setReaction({ skipped: false, metrics });
            setStep(4);
          }}
        />
      )}
      {step === 4 && (
        <>
          <div className="card">
            <h2>Schritt D · Trade-Daten</h2>
            <label className="field">Ticker
              <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="z. B. SAP" />
            </label>
            <div className="chips" style={{ marginBottom: 12 }}>
              {recent.map((t) => (
                <button key={t} className={`chip ${ticker === t ? "active" : ""}`} onClick={() => setTicker(t)}>{t}</button>
              ))}
            </div>
            <p className="muted">Richtung</p>
            <div className="chips" style={{ margin: "8px 0 12px" }}>
              <button className={`choice ${direction === "long" ? "active" : ""}`} onClick={() => setDirection("long")}>Long</button>
              <button className={`choice ${direction === "short" ? "active" : ""}`} onClick={() => setDirection("short")}>Short</button>
            </div>
            <p className="muted">Setup-Typ</p>
            <div className="chips" style={{ margin: "8px 0 12px" }}>
              {SETUP_TYPES.map((s) => (
                <button key={s} className={`chip ${setup === s ? "active" : ""}`} onClick={() => setSetup(s)}>{s}</button>
              ))}
            </div>
            <p className="muted">Koffein heute</p>
            <div className="chips" style={{ margin: "8px 0 12px" }}>
              <button className={`choice ${caffeine === true ? "active" : ""}`} onClick={() => setCaffeine(true)}>Ja</button>
              <button className={`choice ${caffeine === false ? "active" : ""}`} onClick={() => setCaffeine(false)}>Nein</button>
            </div>
            <p className="muted">Schlafqualität</p>
            <div className="scale" style={{ margin: "8px 0 12px" }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={`choice ${sleep === n ? "active" : ""}`} onClick={() => setSleep(n)}>{n}</button>
              ))}
            </div>
            <p className="muted">Ruhe / Fokus</p>
            <div className="scale" style={{ margin: "8px 0 12px" }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={`choice ${calm === n ? "active" : ""}`} onClick={() => setCalm(n)}>{n}</button>
              ))}
            </div>
            <label className="field">Begründung
              <textarea value={voice.rationale} onChange={(e) => setVoice({ ...voice, rationale: e.target.value })} />
            </label>
          </div>
          {preview && <AmpelView ampel={preview} />}
          <button className="btn primary" disabled={!ticker || caffeine == null || sleep == null || calm == null} onClick={save}>
            Check-in speichern
          </button>
        </>
      )}
      {step === 5 && ampel && saved && (
        <>
          <AmpelView ampel={ampel} />
          <div className="okbox">Check-in für {saved.ticker} gespeichert. Status: Offen.</div>
        </>
      )}
    </>
  );
}
