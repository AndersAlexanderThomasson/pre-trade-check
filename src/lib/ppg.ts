import { clamp, mean, median, stdev } from "./math";
import type { SignalQuality } from "./types";

export type PpgSample = { t: number; v: number };

export type PpgResult = {
  hrBpm: number;
  rmssdMs: number;
  sdnnMs: number;
  quality: SignalQuality;
  peaks: number;
  durationS: number;
  waveform: number[];
  motionScore: number;
  reason: string;
};

const FS = 30;
const MIN_HZ = 0.7;
const MAX_HZ = 3.5;

function resample(samples: PpgSample[], fs: number): number[] {
  if (samples.length < 2) return samples.map((s) => s.v);
  const start = samples[0].t;
  const end = samples[samples.length - 1].t;
  const n = Math.max(2, Math.floor(((end - start) / 1000) * fs) + 1);
  const out: number[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = start + (i * 1000) / fs;
    while (j < samples.length - 2 && samples[j + 1].t < t) j += 1;
    const a = samples[j];
    const b = samples[Math.min(j + 1, samples.length - 1)];
    const span = Math.max(1, b.t - a.t);
    const u = clamp((t - a.t) / span, 0, 1);
    out.push(a.v + (b.v - a.v) * u);
  }
  return out;
}

function movingAverage(signal: number[], window: number): number[] {
  const w = Math.max(1, window);
  const out = new Array<number>(signal.length);
  let acc = 0;
  for (let i = 0; i < signal.length; i++) {
    acc += signal[i];
    if (i >= w) acc -= signal[i - w];
    out[i] = acc / Math.min(i + 1, w);
  }
  return out;
}

function detrend(signal: number[], fs: number): number[] {
  const trend = movingAverage(signal, Math.round(fs * 1.6));
  return signal.map((v, i) => v - trend[i]);
}

function biquadBandpass(signal: number[], fs: number, f0: number, q: number): number[] {
  const w0 = (2 * Math.PI * f0) / fs;
  const alpha = Math.sin(w0) / (2 * q);
  const b0 = alpha;
  const b1 = 0;
  const b2 = -alpha;
  const a0 = 1 + alpha;
  const a1 = -2 * Math.cos(w0);
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return signal.map((x0) => {
    const y0 = (b0 / a0) * x0 + (b1 / a0) * x1 + (b2 / a0) * x2 - (a1 / a0) * y1 - (a2 / a0) * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    return y0;
  });
}

export function bandpass(signal: number[], fs = FS): number[] {
  const hp = biquadBandpass(signal, fs, MIN_HZ, 0.707);
  return biquadBandpass(hp, fs, MAX_HZ, 0.707);
}

export function filterPpg(raw: number[], fs = FS): number[] {
  return bandpass(detrend(raw, fs), fs);
}

function detectPeaks(signal: number[], fs: number): number[] {
  const minDist = Math.round(fs * 0.33);
  const threshold = mean(signal) + 0.25 * stdev(signal);
  const peaks: number[] = [];
  for (let i = 2; i < signal.length - 2; i++) {
    if (
      signal[i] > threshold &&
      signal[i] >= signal[i - 1] &&
      signal[i] >= signal[i + 1] &&
      signal[i] > signal[i - 2] &&
      signal[i] > signal[i + 2]
    ) {
      if (peaks.length === 0 || i - peaks[peaks.length - 1] >= minDist) {
        peaks.push(i);
      } else if (signal[i] > signal[peaks[peaks.length - 1]]) {
        peaks[peaks.length - 1] = i;
      }
    }
  }
  return peaks;
}

function rrIntervals(peaks: number[], fs: number): number[] {
  const rr: number[] = [];
  for (let i = 1; i < peaks.length; i++) {
    const ms = ((peaks[i] - peaks[i - 1]) / fs) * 1000;
    if (ms >= 300 && ms <= 1500) rr.push(ms);
  }
  return rr;
}

function rmssd(rr: number[]): number {
  if (rr.length < 2) return 0;
  let acc = 0;
  for (let i = 1; i < rr.length; i++) acc += (rr[i] - rr[i - 1]) ** 2;
  return Math.sqrt(acc / (rr.length - 1));
}

function motionScore(raw: number[], fs: number): number {
  if (raw.length < fs) return 1;
  const window = Math.round(fs * 0.8);
  const chunks: number[] = [];
  for (let i = 0; i + window <= raw.length; i += window) {
    chunks.push(stdev(raw.slice(i, i + window)));
  }
  if (chunks.length < 2) return 0;
  const m = mean(chunks);
  if (m < 1e-6) return 1;
  return stdev(chunks) / m;
}

export function qualityFromMetrics(opts: {
  peaks: number;
  durationS: number;
  rr: number[];
  snr: number;
  motion: number;
  coverage: number;
}): { quality: SignalQuality; reason: string } {
  const expected = Math.max(1, opts.durationS * 0.7);
  if (opts.coverage < 0.35) {
    return { quality: "poor", reason: "Finger bedeckt die Kamera nicht vollständig." };
  }
  if (opts.peaks < expected * 0.55 || opts.rr.length < 8) {
    return { quality: "poor", reason: "Zu wenige klare Pulsschläge erkannt." };
  }
  const cv = opts.rr.length ? stdev(opts.rr) / Math.max(1, mean(opts.rr)) : 1;
  if (opts.motion > 0.85 || cv > 0.28) {
    return { quality: "poor", reason: "Bewegung oder unruhiges Signal erkannt." };
  }
  if (opts.snr < 1.4 || cv > 0.16 || opts.motion > 0.45) {
    return { quality: "medium", reason: "Signal brauchbar, aber nicht optimal." };
  }
  return { quality: "good", reason: "Stabiles Pulssignal." };
}

export function analyzePpg(samples: PpgSample[], fs = FS): PpgResult {
  if (samples.length < fs * 8) {
    return {
      hrBpm: 0,
      rmssdMs: 0,
      sdnnMs: 0,
      quality: "poor",
      peaks: 0,
      durationS: 0,
      waveform: [],
      motionScore: 1,
      reason: "Messung zu kurz.",
    };
  }
  const durationS = (samples[samples.length - 1].t - samples[0].t) / 1000;
  const raw = resample(samples, fs);
  const coverage = raw.filter((v) => v > 40).length / raw.length;
  const filtered = filterPpg(raw, fs);
  const peaks = detectPeaks(filtered, fs);
  const rr = rrIntervals(peaks, fs);
  const hrBpm = rr.length ? 60000 / median(rr) : 0;
  const snr = stdev(filtered) / Math.max(0.4, stdev(raw.map((v, i) => v - (raw[i - 1] ?? v))));
  const motion = motionScore(raw, fs);
  const { quality, reason } = qualityFromMetrics({
    peaks: peaks.length,
    durationS,
    rr,
    snr,
    motion,
    coverage,
  });
  const tail = filtered.slice(-Math.round(fs * 4));
  const scale = Math.max(1, ...tail.map((v) => Math.abs(v)));
  return {
    hrBpm: Math.round(hrBpm),
    rmssdMs: Math.round(rmssd(rr)),
    sdnnMs: Math.round(stdev(rr)),
    quality,
    peaks: peaks.length,
    durationS,
    waveform: tail.map((v) => v / scale),
    motionScore: motion,
    reason,
  };
}

export function liveWaveform(samples: PpgSample[], fs = FS): number[] {
  if (samples.length < 8) return [];
  const raw = resample(samples.slice(-Math.round(fs * 6)), fs);
  const filtered = filterPpg(raw, fs);
  const scale = Math.max(1, ...filtered.map((v) => Math.abs(v)));
  return filtered.map((v) => v / scale);
}

export function syntheticPpg(opts: {
  durationS: number;
  bpm: number;
  fs?: number;
  noise?: number;
  hrvMs?: number;
}): PpgSample[] {
  const fs = opts.fs ?? FS;
  const noise = opts.noise ?? 1.2;
  const hrv = opts.hrvMs ?? 35;
  const samples: PpgSample[] = [];
  let t = 0;
  const end = opts.durationS * 1000;
  let nextBeat = 0;
  const beats: number[] = [];
  while (nextBeat < end + 500) {
    beats.push(nextBeat);
    const jitter = (Math.sin(nextBeat / 700) * hrv) / 2;
    nextBeat += 60000 / opts.bpm + jitter;
  }
  while (t <= end) {
    let v = 140;
    for (const beat of beats) {
      const dt = (t - beat) / 1000;
      if (dt >= -0.05 && dt < 0.45) {
        v += 28 * Math.exp(-((dt - 0.08) ** 2) / 0.004) - 8 * Math.exp(-((dt - 0.22) ** 2) / 0.006);
      }
    }
    v += (Math.random() - 0.5) * noise;
    samples.push({ t, v });
    t += 1000 / fs;
  }
  return samples;
}
