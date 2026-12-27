"use client";

import { useEffect, useRef, useState } from "react";
import { ensureNativePermissions, nativePlugin } from "@/lib/native";
import { analyzePpg, liveWaveform, type PpgResult, type PpgSample } from "@/lib/ppg";
import { QUALITY_LABEL } from "@/lib/types";
import { Waveform } from "./Waveform";

type Props = {
  durationS: number;
  onDone: (result: PpgResult) => void;
  onSkip: () => void;
  onManual: (hr: number, rmssd: number, sdnn: number) => void;
};

export function PpgCapture({ durationS, onDone, onSkip, onManual }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const samplesRef = useRef<PpgSample[]>([]);
  const rafRef = useRef<number>(0);
  const nativeStopRef = useRef<(() => void) | null>(null);
  const nativeTimerRef = useRef<number>(0);
  const [phase, setPhase] = useState<"idle" | "run" | "result" | "manual">("idle");
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [progress, setProgress] = useState(0);
  const [wave, setWave] = useState<number[]>([]);
  const [liveHint, setLiveHint] = useState("Lege den Finger ruhig auf Kamera und Blitz.");
  const [result, setResult] = useState<PpgResult | null>(null);
  const [manualHr, setManualHr] = useState("");
  const [manualRmssd, setManualRmssd] = useState("");
  const [manualSdnn, setManualSdnn] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  useEffect(() => () => stopCamera(), []);

  function stopCamera() {
    cancelAnimationFrame(rafRef.current);
    window.clearInterval(nativeTimerRef.current);
    nativeStopRef.current?.();
    nativeStopRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void nativePlugin()?.setTorch({ enabled: false }).catch(() => undefined);
    void nativePlugin()?.stopPpg().catch(() => undefined);
  }

  async function start() {
    setError(null);
    setResult(null);
    samplesRef.current = [];
    const plugin = nativePlugin();
    if (plugin) {
      try {
        await ensureNativePermissions();
        samplesRef.current = [];
        const started = performance.now();
        const handle = await plugin.addListener("ppgSample", (sample) => {
          samplesRef.current.push({ t: sample.t, v: sample.v });
        });
        nativeStopRef.current = () => handle.remove();
        await plugin.startPpg();
        setTorchOn(true);
        setPhase("run");
        nativeTimerRef.current = window.setInterval(() => {
          const elapsed = (performance.now() - started) / 1000;
          setProgress(Math.min(1, elapsed / durationS));
          if (samplesRef.current.length > 8) {
            setWave(liveWaveform(samplesRef.current));
            const recent = samplesRef.current.slice(-20).map((s) => s.v);
            const avg = recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
            setLiveHint(avg < 40 ? "Finger vollständiger auflegen – Bild ist zu dunkel." : "Ruhig halten. Nicht drücken, nur auflegen.");
          }
          if (elapsed >= durationS) finish();
        }, 200);
        return;
      } catch {
        stopCamera();
        setError(null);
      }
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Dieser Browser unterstützt keine Kameramessung. Du kannst überspringen oder Werte manuell eintragen.");
      return;
    }
    try {
      await ensureNativePermissions();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 30 },
        },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const track = stream.getVideoTracks()[0];
      try {
        await track.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] });
        setTorchOn(true);
      } catch {
        try {
          await nativePlugin()?.setTorch({ enabled: true });
          setTorchOn(true);
        } catch {
          setTorchOn(false);
        }
      }
      setPhase("run");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const started = performance.now();
      const tick = () => {
        if (!ctx || !video.videoWidth) {
          rafRef.current = requestAnimationFrame(tick);
          return;
        }
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let red = 0;
        const pixels = frame.length / 4;
        for (let i = 0; i < frame.length; i += 4) red += frame[i];
        const meanRed = red / pixels;
        const now = performance.now();
        samplesRef.current.push({ t: now, v: meanRed });
        const elapsed = (now - started) / 1000;
        setProgress(Math.min(1, elapsed / durationS));
        if (samplesRef.current.length % 6 === 0) {
          setWave(liveWaveform(samplesRef.current));
          const recent = samplesRef.current.slice(-20).map((s) => s.v);
          const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
          if (avg < 50) setLiveHint("Finger vollständiger auflegen – Bild ist zu dunkel.");
          else setLiveHint("Ruhig halten. Nicht drücken, nur auflegen.");
        }
        if (elapsed >= durationS) {
          finish();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError("Kamerazugriff wurde verweigert. Du kannst die Messung überspringen oder Puls/HRV manuell eintragen.");
      } else if (name === "NotFoundError") {
        setError("Keine Kamera gefunden. Auf dem Desktop kannst du überspringen oder Werte manuell eintragen.");
      } else {
        setError("Kamera konnte nicht gestartet werden. Bitte erneut versuchen oder überspringen.");
      }
    }
  }

  function finish() {
    stopCamera();
    const analyzed = analyzePpg(samplesRef.current);
    setResult(analyzed);
    setPhase("result");
  }

  return (
    <div className="card">
      <h2>Schritt A · Finger-PPG</h2>
      <p className="lead">
        {durationS} Sekunden mit Rückkamera und LED-Blitz. Die Messung ist unabhängig vom Umgebungslicht.
      </p>
      <video ref={videoRef} className="preview" playsInline muted style={{ display: phase === "run" ? "block" : "none" }} />
      {error && <div className="error" ref={errorRef}>{error}</div>}
      {phase === "idle" && (
        <>
          <p className="hint">Zeigefinger vollständig auf Rückkamera und Blitz legen. Handy ruhig halten.</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={start}>Messung starten</button>
            <button className="btn ghost" onClick={() => setPhase("manual")}>Manuell eintragen</button>
            <button className="btn ghost" onClick={onSkip}>PPG überspringen</button>
          </div>
        </>
      )}
      {phase === "run" && (
        <>
          <div className="progress"><span style={{ width: `${progress * 100}%` }} /></div>
          <Waveform values={wave} />
          <p className="hint">{liveHint} {torchOn ? "Blitz ist an." : "Blitz nicht verfügbar – Messung läuft trotzdem."}</p>
          <p className="muted">{Math.round(progress * durationS)} / {durationS} s</p>
        </>
      )}
      {phase === "result" && result && (
        <>
          <div className="stats">
            <div className="stat"><span>Puls</span><strong>{result.hrBpm || "–"} BPM</strong></div>
            <div className="stat"><span>RMSSD</span><strong>{result.rmssdMs || "–"} ms</strong></div>
            <div className="stat"><span>SDNN</span><strong>{result.sdnnMs || "–"} ms</strong></div>
          </div>
          <p style={{ marginTop: 10 }}>
            Signalqualität: <strong>{QUALITY_LABEL[result.quality]}</strong> · {result.reason}
          </p>
          {result.quality === "poor" ? (
            <div className="warn">Das Signal ist zu unruhig. Bitte wiederholen, statt verrauschte Werte zu speichern.</div>
          ) : (
            <div className="okbox">Messung verwendbar.</div>
          )}
          <div className="row">
            <button className="btn ghost" onClick={() => { setPhase("idle"); setResult(null); }}>Wiederholen</button>
            {result.quality !== "poor" && (
              <button className="btn primary" onClick={() => onDone(result)}>Übernehmen</button>
            )}
            <button className="btn ghost" onClick={onSkip}>Überspringen</button>
          </div>
        </>
      )}
      {phase === "manual" && (
        <>
          <label className="field">Puls (BPM)<input inputMode="numeric" value={manualHr} onChange={(e) => setManualHr(e.target.value)} /></label>
          <label className="field">HRV RMSSD (ms)<input inputMode="numeric" value={manualRmssd} onChange={(e) => setManualRmssd(e.target.value)} /></label>
          <label className="field">SDNN (ms)<input inputMode="numeric" value={manualSdnn} onChange={(e) => setManualSdnn(e.target.value)} /></label>
          <div className="row">
            <button
              className="btn primary"
              onClick={() => onManual(Number(manualHr), Number(manualRmssd), Number(manualSdnn))}
              disabled={!manualHr}
            >
              Manuelle Werte übernehmen
            </button>
            <button className="btn ghost" onClick={() => setPhase("idle")}>Zurück</button>
          </div>
        </>
      )}
    </div>
  );
}
