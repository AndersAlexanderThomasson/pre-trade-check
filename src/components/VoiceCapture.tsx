"use client";

import { useEffect, useRef, useState } from "react";
import { ensureNativePermissions, nativePlugin } from "@/lib/native";
import { analyzeVoice, mixToMono, type VoiceMetrics } from "@/lib/voice";

type Props = {
  durationS: number;
  baselinePitch: number | null;
  onDone: (metrics: VoiceMetrics | null, transcript: string) => void;
  onSkip: () => void;
};

export function VoiceCapture({ durationS, baselinePitch, onDone, onSkip }: Props) {
  const [phase, setPhase] = useState<"idle" | "run" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [metrics, setMetrics] = useState<VoiceMetrics | null>(null);
  const [speechOk, setSpeechOk] = useState(true);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const recogRef = useRef<SpeechRecognition | null>(null);
  const timerRef = useRef<number>(0);
  const startedRef = useRef(0);
  const nativeSpeechStop = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup(), []);

  function cleanup() {
    window.clearInterval(timerRef.current);
    try { mediaRef.current?.stop(); } catch { /* ignore */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    try { recogRef.current?.stop(); } catch { /* ignore */ }
    nativeSpeechStop.current?.();
    nativeSpeechStop.current = null;
    void nativePlugin()?.stopSpeech().catch(() => undefined);
  }

  async function start() {
    setError(null);
    setTranscript("");
    setMetrics(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Mikrofon wird von diesem Browser nicht unterstützt. Du kannst den Text trotzdem eintragen.");
      setPhase("done");
      return;
    }
    try {
      await ensureNativePermissions();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => void finishAudio();
      mediaRef.current = recorder;
      recorder.start();
      startedRef.current = Date.now();
      setPhase("run");
      setElapsed(0);
      timerRef.current = window.setInterval(() => {
        const sec = (Date.now() - startedRef.current) / 1000;
        setElapsed(sec);
        if (sec >= durationS) stop();
      }, 200);

      const plugin = nativePlugin();
      if (plugin) {
        const handle = await plugin.addListener("speechResult", (event) => {
          if (event.text) setTranscript(event.text);
        });
        nativeSpeechStop.current = () => handle.remove();
        try {
          await plugin.startSpeech();
          setSpeechOk(true);
        } catch {
          setSpeechOk(false);
        }
      }
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!plugin && Ctor) {
        const recog = new Ctor();
        recog.lang = "de-DE";
        recog.continuous = true;
        recog.interimResults = true;
        recog.onresult = (event) => {
          let text = "";
          for (let i = 0; i < event.results.length; i++) {
            text += event.results[i][0].transcript;
          }
          setTranscript(text.trim());
        };
        recog.onerror = () => setSpeechOk(false);
        recogRef.current = recog;
        try { recog.start(); } catch { setSpeechOk(false); }
      } else {
        setSpeechOk(false);
      }
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError("Mikrofonzugriff wurde verweigert. Du kannst die Begründung trotzdem eintippen.");
      } else {
        setError("Mikrofon konnte nicht gestartet werden. Textfeld bleibt verfügbar.");
      }
      setPhase("done");
    }
  }

  function stop() {
    window.clearInterval(timerRef.current);
    try { recogRef.current?.stop(); } catch { /* ignore */ }
    if (mediaRef.current && mediaRef.current.state !== "inactive") mediaRef.current.stop();
    else void finishAudio();
  }

  async function finishAudio() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunksRef.current, { type: mediaRef.current?.mimeType || "audio/webm" });
    if (blob.size > 0) {
      try {
        const ctx = new AudioContext();
        const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
        const pcm = mixToMono(buffer);
        setMetrics(analyzeVoice(pcm, buffer.sampleRate));
        await ctx.close();
      } catch {
        setError("Audio konnte nicht ausgewertet werden. Text kannst du trotzdem speichern.");
      }
    }
    setPhase("done");
  }

  const deviation =
    metrics?.pitchHz && baselinePitch
      ? Math.round(((metrics.pitchHz - baselinePitch) / baselinePitch) * 1000) / 10
      : null;

  return (
    <div className="card">
      <h2>Schritt B · Sprach-Check</h2>
      <p className="lead">Sprich etwa {durationS} Sekunden: „Warum nehme ich diesen Trade?“ Du kannst früher stoppen.</p>
      {phase === "idle" && (
        <div className="row">
          <button className="btn primary" onClick={start}>Aufnahme starten</button>
          <button className="btn ghost" onClick={onSkip}>Überspringen</button>
        </div>
      )}
      {phase === "run" && (
        <>
          <div className="progress"><span style={{ width: `${Math.min(100, (elapsed / durationS) * 100)}%` }} /></div>
          <p>Aufnahme läuft · {elapsed.toFixed(1)} / {durationS} s</p>
          <p className="hint">{transcript || "Live-Transkript erscheint hier, sofern der Browser Deutsch erkennt."}</p>
          <button className="btn primary" onClick={stop} disabled={elapsed < 3}>Aufnahme beenden</button>
        </>
      )}
      {phase === "done" && (
        <>
          {metrics && (
            <div className="stats">
              <div className="stat"><span>Tonhöhe F0</span><strong>{metrics.pitchHz || "–"} Hz</strong></div>
              <div className="stat"><span>Abweichung</span><strong>{deviation == null ? "–" : `${deviation} %`}</strong></div>
              <div className="stat"><span>Stimmhaft</span><strong>{Math.round(metrics.voicedRatio * 100)} %</strong></div>
              <div className="stat"><span>Pausen</span><strong>{metrics.pauseCount}</strong></div>
              <div className="stat"><span>Pausenanteil</span><strong>{Math.round(metrics.pauseRatio * 100)} %</strong></div>
              <div className="stat"><span>Sprechtempo</span><strong>{metrics.speakingPace}</strong></div>
            </div>
          )}
          {!speechOk && <p className="hint">Spracherkennung nicht verfügbar – bitte Text selbst prüfen oder eintippen.</p>}
          <label className="field">Trade-Begründung
            <textarea value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder="Warum nehme ich diesen Trade?" />
          </label>
          <div className="row">
            {!metrics && (
              <div className="warn">Keine auswertbare Stimmaufnahme. Der Text kann gespeichert werden, die Stimmwerte bleiben leer.</div>
            )}
            <button
              className="btn primary"
              onClick={() => onDone(metrics && metrics.pitchHz > 0 ? metrics : null, transcript)}
            >
              Weiter
            </button>
            <button className="btn ghost" onClick={() => setPhase("idle")}>Wiederholen</button>
          </div>
        </>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
}
