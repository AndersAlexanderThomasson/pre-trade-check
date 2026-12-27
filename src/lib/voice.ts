import { mean, median, stdev } from "./math";

export type VoiceMetrics = {
  pitchHz: number;
  voicedRatio: number;
  pauseCount: number;
  pauseRatio: number;
  speakingPace: number;
  durationS: number;
};

function autocorrelationPitch(frame: Float32Array, sampleRate: number): number | null {
  const minHz = 70;
  const maxHz = 400;
  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(frame.length - 2, Math.floor(sampleRate / minHz));
  let bestLag = -1;
  let bestCorr = 0;
  let energy = 0;
  for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
  if (energy / frame.length < 1e-5) return null;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < frame.length - lag; i++) corr += frame[i] * frame[i + lag];
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestLag < 0 || bestCorr / energy < 0.3) return null;
  return sampleRate / bestLag;
}

export function analyzeVoice(pcm: Float32Array, sampleRate: number): VoiceMetrics {
  const durationS = pcm.length / sampleRate;
  const frameSize = Math.round(sampleRate * 0.04);
  const hop = Math.round(sampleRate * 0.02);
  const pitches: number[] = [];
  const voicedFlags: boolean[] = [];
  const energies: number[] = [];

  for (let start = 0; start + frameSize <= pcm.length; start += hop) {
    const frame = pcm.subarray(start, start + frameSize);
    let energy = 0;
    for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
    energy = Math.sqrt(energy / frame.length);
    energies.push(energy);
    const pitch = autocorrelationPitch(frame, sampleRate);
    if (pitch) {
      pitches.push(pitch);
      voicedFlags.push(true);
    } else {
      voicedFlags.push(false);
    }
  }

  const energyFloor = Math.max(0.01, percentileSafe(energies, 0.25) * 1.4);
  const speechFlags = voicedFlags.map((voiced, i) => voiced || energies[i] > energyFloor * 1.8);
  const voicedRatio = speechFlags.length ? speechFlags.filter(Boolean).length / speechFlags.length : 0;

  let pauseCount = 0;
  let pauseFrames = 0;
  let inPause = false;
  let pauseLen = 0;
  const minPauseFrames = Math.max(3, Math.round(0.25 / 0.02));
  for (const speaking of speechFlags) {
    if (!speaking) {
      pauseLen += 1;
      inPause = true;
    } else if (inPause) {
      if (pauseLen >= minPauseFrames) {
        pauseCount += 1;
        pauseFrames += pauseLen;
      }
      pauseLen = 0;
      inPause = false;
    }
  }
  if (inPause && pauseLen >= minPauseFrames) {
    pauseCount += 1;
    pauseFrames += pauseLen;
  }

  const pauseRatio = speechFlags.length ? pauseFrames / speechFlags.length : 0;
  const pitchHz = pitches.length ? median(pitches) : 0;
  const speakingPace = durationS > 0 ? (speechFlags.filter(Boolean).length * 0.02) / durationS * 4.2 : 0;

  return {
    pitchHz: Math.round(pitchHz * 10) / 10,
    voicedRatio: Math.round(voicedRatio * 1000) / 1000,
    pauseCount,
    pauseRatio: Math.round(pauseRatio * 1000) / 1000,
    speakingPace: Math.round(speakingPace * 100) / 100,
    durationS: Math.round(durationS * 10) / 10,
  };
}

function percentileSafe(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

export function pitchDeviationPct(current: number | null, baseline: number | null): number | null {
  if (!current || !baseline) return null;
  return Math.round(((current - baseline) / baseline) * 1000) / 10;
}

export function mixToMono(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  const out = new Float32Array(length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) out[i] += data[i] / buffer.numberOfChannels;
  }
  return out;
}

export function downsample(pcm: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return pcm;
  const ratio = fromRate / toRate;
  const length = Math.floor(pcm.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(pcm.length, Math.floor((i + 1) * ratio));
    out[i] = mean(Array.from(pcm.subarray(start, Math.max(start + 1, end))));
  }
  return out;
}

export function voiceStability(pitches: number[]): number {
  return stdev(pitches);
}
