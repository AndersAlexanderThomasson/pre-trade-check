"use client";

import { useEffect, useRef, useState } from "react";
import { buildTrials, scoreReaction, type ReactionMetrics, type TrialKind, type TrialResult } from "@/lib/reaction";

type Props = {
  onDone: (metrics: ReactionMetrics) => void;
  onSkip: () => void;
};

export function ReactionTest({ onDone, onSkip }: Props) {
  const [phase, setPhase] = useState<"idle" | "run" | "done">("idle");
  const [stimulus, setStimulus] = useState<TrialKind | "wait">("wait");
  const [metrics, setMetrics] = useState<ReactionMetrics | null>(null);
  const [index, setIndex] = useState(0);
  const trialsRef = useRef<TrialKind[]>([]);
  const resultsRef = useRef<TrialResult[]>([]);
  const shownAt = useRef(0);
  const tapped = useRef(false);
  const timeoutRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(timeoutRef.current), []);

  function start() {
    trialsRef.current = buildTrials(8);
    resultsRef.current = [];
    setIndex(0);
    setPhase("run");
    nextTrial(0);
  }

  function nextTrial(i: number) {
    if (i >= trialsRef.current.length) {
      const scored = scoreReaction(resultsRef.current);
      setMetrics(scored);
      setPhase("done");
      setStimulus("wait");
      return;
    }
    setIndex(i);
    setStimulus("wait");
    tapped.current = false;
    timeoutRef.current = window.setTimeout(() => {
      const kind = trialsRef.current[i];
      setStimulus(kind);
      shownAt.current = performance.now();
      timeoutRef.current = window.setTimeout(() => closeTrial(i, kind), 900);
    }, 280 + Math.random() * 420);
  }

  function closeTrial(i: number, kind: TrialKind) {
    const didTap = tapped.current;
    resultsRef.current.push({
      kind,
      tapped: didTap,
      reactionMs: kind === "go" && didTap ? Math.round(performance.now() - shownAt.current) : null,
      falseTap: kind === "nogo" && didTap,
      miss: kind === "go" && !didTap,
    });
    nextTrial(i + 1);
  }

  function onTap() {
    if (phase !== "run" || stimulus === "wait" || tapped.current) return;
    tapped.current = true;
    window.clearTimeout(timeoutRef.current);
    closeTrial(index, stimulus);
  }

  return (
    <div className="card">
      <h2>Schritt C · Impuls- / Reaktionstest</h2>
      <p className="lead">10 Sekunden, 8 Durchgänge: bei Grün sofort tippen, bei Rot die Finger stillhalten.</p>
      {phase === "idle" && (
        <div className="row">
          <button className="btn primary" onClick={start}>Test starten</button>
          <button className="btn ghost" onClick={onSkip}>Überspringen</button>
        </div>
      )}
      {phase === "run" && (
        <>
          <p className="muted">Durchgang {index + 1} / 8</p>
          <button
            className={`stimulus ${stimulus === "wait" ? "wait" : stimulus}`}
            onClick={onTap}
            type="button"
            style={{ width: "100%" }}
          >
            {stimulus === "wait" ? "Bereit…" : stimulus === "go" ? "TIPPEN" : "HALTEN"}
          </button>
        </>
      )}
      {phase === "done" && metrics && (
        <>
          <div className="stats">
            <div className="stat"><span>Median</span><strong>{metrics.medianMs || "–"} ms</strong></div>
            <div className="stat"><span>Streuung</span><strong>{metrics.sdMs} ms</strong></div>
            <div className="stat"><span>No-Go-Fehler</span><strong>{metrics.nogoErrors}</strong></div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={() => onDone(metrics)}>Übernehmen</button>
            <button className="btn ghost" onClick={start}>Wiederholen</button>
          </div>
        </>
      )}
    </div>
  );
}
