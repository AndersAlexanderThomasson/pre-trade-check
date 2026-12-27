import assert from "node:assert/strict";
import { test } from "node:test";
import { computeAmpel } from "./ampel";
import { analyzePpg, syntheticPpg } from "./ppg";
import { scoreReaction } from "./reaction";
import { detectPatterns } from "./stats";
import { SAMPLE_BASELINE, SAMPLE_CHECKINS } from "./sample-data";
import type { ActiveBaseline } from "./types";

const emptyBaseline: ActiveBaseline = {
  ppg: { hrBpm: null, rmssdMs: null, sdnnMs: null, count: 0, lastAt: null },
  voice: { pitchHz: null, voicedRatio: null, pauseRatio: null, speakingPace: null, count: 0, lastAt: null },
  reaction: { medianMs: null, sdMs: null, nogoErrors: null, count: 0, lastAt: null },
};

test("synthetic PPG recovers heart rate near the source BPM", () => {
  const samples = syntheticPpg({ durationS: 40, bpm: 72, noise: 0.6, hrvMs: 20 });
  const result = analyzePpg(samples);
  assert.ok(result.hrBpm >= 64 && result.hrBpm <= 80, `hr ${result.hrBpm}`);
  assert.ok(result.peaks >= 20, `peaks ${result.peaks}`);
  assert.notEqual(result.quality, "poor");
});

test("ampel turns red on strong deviations from baseline", () => {
  const result = computeAmpel(
    {
      hrBpm: 86,
      rmssdMs: 22,
      sdnnMs: 24,
      signalQuality: "good",
      pitchDeviationPct: 18,
      voicedRatio: 0.4,
      pauseRatio: 0.5,
      speakingPace: 3.4,
      reactionMedianMs: 420,
      reactionSdMs: 90,
      nogoErrors: 2,
      caffeine: true,
      sleepQuality: 1,
      calmFocus: 2,
    },
    SAMPLE_BASELINE,
    4,
  );
  assert.equal(result.color, "red");
  assert.equal(result.phase, "learning");
  assert.ok(result.signals.some((s) => s.level === "red"));
});

test("ampel stays green near baseline", () => {
  const result = computeAmpel(
    {
      hrBpm: 65,
      rmssdMs: 47,
      sdnnMs: 55,
      signalQuality: "good",
      pitchDeviationPct: 1,
      voicedRatio: 0.61,
      pauseRatio: 0.23,
      speakingPace: 2.4,
      reactionMedianMs: 318,
      reactionSdMs: 36,
      nogoErrors: 0,
      caffeine: false,
      sleepQuality: 4,
      calmFocus: 4,
    },
    SAMPLE_BASELINE,
    22,
  );
  assert.equal(result.color, "green");
  assert.equal(result.phase, "calibrated");
});

test("reaction scoring counts nogo errors and median RT", () => {
  const metrics = scoreReaction([
    { kind: "go", tapped: true, reactionMs: 300, falseTap: false, miss: false },
    { kind: "go", tapped: true, reactionMs: 340, falseTap: false, miss: false },
    { kind: "nogo", tapped: true, reactionMs: 280, falseTap: true, miss: false },
    { kind: "go", tapped: false, reactionMs: null, falseTap: false, miss: true },
  ]);
  assert.equal(metrics.nogoErrors, 1);
  assert.equal(metrics.goMisses, 1);
  assert.equal(metrics.medianMs, 320);
});

test("patterns stay empty below five closed trades and appear on sample data", () => {
  assert.equal(detectPatterns(SAMPLE_CHECKINS.slice(0, 3), SAMPLE_BASELINE).length, 0);
  const patterns = detectPatterns(SAMPLE_CHECKINS, SAMPLE_BASELINE);
  assert.ok(patterns.length >= 1);
});

test("implausibly fast reaction time is not treated as calm", () => {
  const result = computeAmpel(
    {
      hrBpm: 65,
      rmssdMs: 47,
      sdnnMs: 55,
      signalQuality: "good",
      pitchDeviationPct: 1,
      voicedRatio: 0.61,
      pauseRatio: 0.23,
      speakingPace: 2.4,
      reactionMedianMs: 31,
      reactionSdMs: 8,
      nogoErrors: 0,
      caffeine: false,
      sleepQuality: 4,
      calmFocus: 4,
    },
    SAMPLE_BASELINE,
    2,
  );
  assert.equal(result.color, "yellow");
});

test("missing baseline does not invent a red light from pulse alone", () => {
  const result = computeAmpel(
    {
      hrBpm: 90,
      rmssdMs: 20,
      sdnnMs: 20,
      signalQuality: "good",
      pitchDeviationPct: null,
      voicedRatio: null,
      pauseRatio: null,
      speakingPace: null,
      reactionMedianMs: null,
      reactionSdMs: null,
      nogoErrors: 0,
      caffeine: false,
      sleepQuality: 4,
      calmFocus: 4,
    },
    emptyBaseline,
    0,
  );
  assert.equal(result.color, "green");
});
