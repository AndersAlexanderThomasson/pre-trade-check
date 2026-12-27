import { computeAmpel } from "./ampel";
import { activeBaseline } from "./baseline";
import { detectPatterns, groupedStats, overallStats } from "./stats";
import { TRADE_TAGS, type BaselineRow, type CheckinRow, type SettingsRow } from "./types";
import { pitchDeviationPct } from "./voice";

const DB_NAME = "pretrade-check";
const DB_VERSION = 1;

type StoreName = "settings" | "baselines" | "checkins";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings");
      if (!db.objectStoreNames.contains("baselines")) db.createObjectStore("baselines", { keyPath: "id" });
      if (!db.objectStoreNames.contains("checkins")) db.createObjectStore("checkins", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Lokale Datenbank konnte nicht geöffnet werden."));
  });
}

async function withStore<T>(name: StoreName, mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const store = tx.objectStore(name);
    const req = fn(store);
    tx.oncomplete = () => {
      db.close();
      resolve((req ? req.result : undefined) as T);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Lokaler Speichervorgang fehlgeschlagen."));
    };
    if (req) {
      req.onerror = () => reject(req.error ?? new Error("Lokaler Speichervorgang fehlgeschlagen."));
    }
  });
}

async function getAll<T>(name: StoreName): Promise<T[]> {
  return withStore<T[]>(name, "readonly", (store) => store.getAll());
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function str(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s ? s : null;
}

function boolOrNull(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  return null;
}

function byNewest<T extends { created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function localSettings(): Promise<SettingsRow> {
  const stored = await withStore<SettingsRow | undefined>("settings", "readonly", (store) => store.get("main"));
  return stored ?? { ppg_duration_s: 45, voice_duration_s: 20 };
}

export async function saveLocalSettings(body: { ppg_duration_s?: number; voice_duration_s?: number }): Promise<SettingsRow> {
  const next = {
    ppg_duration_s: Math.min(60, Math.max(30, Math.round(Number(body.ppg_duration_s ?? 45)))),
    voice_duration_s: Math.min(25, Math.max(10, Math.round(Number(body.voice_duration_s ?? 20)))),
  };
  await withStore("settings", "readwrite", (store) => store.put(next, "main"));
  return next;
}

export async function localBaselines(): Promise<BaselineRow[]> {
  return byNewest(await getAll<BaselineRow>("baselines"));
}

export async function addLocalBaseline(body: Record<string, unknown>): Promise<{ id: string; items: BaselineRow[]; active: ReturnType<typeof activeBaseline> }> {
  if (body.kind !== "ppg" && body.kind !== "voice" && body.kind !== "reaction") {
    throw new Error("Ungültige Baseline");
  }
  if (body.kind === "ppg" && body.signal_quality === "poor" && body.force !== true) {
    throw new Error("Signalqualität zu schlecht. Bitte Messung wiederholen.");
  }
  if (body.kind === "voice" && !(Number(body.pitch_hz) > 0)) {
    throw new Error("Keine auswertbare Stimmaufnahme. Bitte Messung wiederholen.");
  }
  if (body.kind === "reaction" && !(Number(body.reaction_median_ms) >= 120)) {
    throw new Error("Reaktionszeit unplausibel. Bitte Test wiederholen.");
  }
  const row: BaselineRow = {
    id: crypto.randomUUID(),
    kind: body.kind,
    hr_bpm: num(body.hr_bpm),
    rmssd_ms: num(body.rmssd_ms),
    sdnn_ms: num(body.sdnn_ms),
    signal_quality: body.signal_quality == null ? null : String(body.signal_quality),
    pitch_hz: num(body.pitch_hz),
    voiced_ratio: num(body.voiced_ratio),
    pause_ratio: num(body.pause_ratio),
    pause_count: num(body.pause_count),
    speaking_pace: num(body.speaking_pace),
    reaction_median_ms: num(body.reaction_median_ms),
    reaction_sd_ms: num(body.reaction_sd_ms),
    nogo_errors: num(body.nogo_errors),
    duration_s: num(body.duration_s),
    created_at: new Date().toISOString(),
  };
  await withStore("baselines", "readwrite", (store) => store.put(row));
  const items = await localBaselines();
  return { id: row.id, items, active: activeBaseline(items) };
}

export async function localCheckins(): Promise<CheckinRow[]> {
  return byNewest(await getAll<CheckinRow>("checkins"));
}

export async function addLocalCheckin(body: Record<string, unknown>): Promise<{ item: CheckinRow; ampel: ReturnType<typeof computeAmpel> }> {
  const ticker = String(body.ticker ?? "").trim().toUpperCase();
  const direction = body.direction === "short" ? "short" : body.direction === "long" ? "long" : null;
  if (!ticker || !direction) throw new Error("Ticker und Richtung sind erforderlich.");
  const baselines = await localBaselines();
  const baseline = activeBaseline(baselines);
  const existing = await localCheckins();
  const closed = existing.filter((r) => r.status === "closed").length;
  const pitchHz = num(body.pitch_hz);
  const voiceUsable = pitchHz != null && pitchHz > 0;
  const deviation = voiceUsable
    ? (num(body.pitch_deviation_pct) ?? pitchDeviationPct(pitchHz, baseline.voice.pitchHz))
    : null;
  const ampel = computeAmpel(
    {
      hrBpm: num(body.hr_bpm),
      rmssdMs: num(body.rmssd_ms),
      sdnnMs: num(body.sdnn_ms),
      signalQuality: str(body.signal_quality),
      pitchDeviationPct: deviation,
      voicedRatio: voiceUsable ? num(body.voiced_ratio) : null,
      pauseRatio: voiceUsable ? num(body.pause_ratio) : null,
      speakingPace: voiceUsable ? num(body.speaking_pace) : null,
      reactionMedianMs: num(body.reaction_median_ms),
      reactionSdMs: num(body.reaction_sd_ms),
      nogoErrors: num(body.nogo_errors),
      caffeine: boolOrNull(body.caffeine),
      sleepQuality: num(body.sleep_quality),
      calmFocus: num(body.calm_focus),
    },
    baseline,
    closed,
  );
  const item: CheckinRow = {
    id: crypto.randomUUID(),
    status: "open",
    ticker,
    direction,
    setup_type: str(body.setup_type),
    caffeine: boolOrNull(body.caffeine),
    sleep_quality: num(body.sleep_quality),
    calm_focus: num(body.calm_focus),
    rationale: str(body.rationale),
    ppg_skipped: Boolean(body.ppg_skipped),
    ppg_manual: Boolean(body.ppg_manual),
    hr_bpm: num(body.hr_bpm),
    rmssd_ms: num(body.rmssd_ms),
    sdnn_ms: num(body.sdnn_ms),
    signal_quality: str(body.signal_quality),
    ppg_duration_s: num(body.ppg_duration_s),
    voice_skipped: Boolean(body.voice_skipped) || !voiceUsable,
    pitch_hz: voiceUsable ? pitchHz : null,
    pitch_deviation_pct: deviation,
    voiced_ratio: voiceUsable ? num(body.voiced_ratio) : null,
    pause_count: voiceUsable ? num(body.pause_count) : null,
    pause_ratio: voiceUsable ? num(body.pause_ratio) : null,
    speaking_pace: voiceUsable ? num(body.speaking_pace) : null,
    voice_duration_s: num(body.voice_duration_s),
    reaction_skipped: Boolean(body.reaction_skipped),
    reaction_median_ms: num(body.reaction_median_ms),
    reaction_sd_ms: num(body.reaction_sd_ms),
    nogo_errors: num(body.nogo_errors),
    go_misses: num(body.go_misses),
    trial_count: num(body.trial_count),
    ampel: ampel.color,
    ampel_phase: ampel.phase,
    ampel_breakdown: ampel,
    outcome: null,
    r_multiple: null,
    pnl: null,
    rule_adherence: null,
    tags: null,
    reflection: null,
    closed_at: null,
    created_at: new Date().toISOString(),
  };
  await withStore("checkins", "readwrite", (store) => store.put(item));
  return { item, ampel };
}

export async function closeLocalCheckin(id: string, body: Record<string, unknown>): Promise<{ item: CheckinRow }> {
  const outcome = body.outcome;
  if (outcome !== "win" && outcome !== "loss" && outcome !== "breakeven") throw new Error("Ergebnis fehlt");
  const adherence = body.rule_adherence;
  if (adherence !== "yes" && adherence !== "partial" && adherence !== "no") throw new Error("Regeltreue fehlt");
  const rMultiple = Number(body.r_multiple);
  if (!Number.isFinite(rMultiple)) throw new Error("R-Multiple fehlt");
  const items = await localCheckins();
  const current = items.find((r) => r.id === id);
  if (!current) throw new Error("Check-in nicht gefunden");
  const tags = Array.isArray(body.tags)
    ? body.tags.map(String).filter((t) => (TRADE_TAGS as readonly string[]).includes(t))
    : [];
  const pnl = body.pnl == null || body.pnl === "" ? null : Number(body.pnl);
  const item: CheckinRow = {
    ...current,
    status: "closed",
    outcome,
    r_multiple: rMultiple,
    pnl: pnl != null && Number.isFinite(pnl) ? pnl : null,
    rule_adherence: adherence,
    tags,
    reflection: body.reflection == null ? null : String(body.reflection),
    closed_at: new Date().toISOString(),
  };
  await withStore("checkins", "readwrite", (store) => store.put(item));
  return { item };
}

export async function localDashboard() {
  const [checkins, baselines] = await Promise.all([localCheckins(), localBaselines()]);
  const baseline = activeBaseline(baselines);
  return {
    checkins,
    baseline,
    overall: overallStats(checkins),
    groups: groupedStats(checkins, baseline),
    patterns: detectPatterns(checkins, baseline),
    closedCount: checkins.filter((c) => c.status === "closed").length,
    openCount: checkins.filter((c) => c.status === "open").length,
  };
}

function csvCell(value: unknown): string {
  if (value == null) return "";
  const raw = Array.isArray(value) ? value.join("|") : String(value);
  if (/[;"\n]/.test(raw)) return `"${raw.replaceAll('"', '""')}"`;
  return raw;
}

export async function localExport(format: "csv" | "json"): Promise<{ filename: string; mime: string; content: string }> {
  const [checkins, baselines, settings] = await Promise.all([localCheckins(), localBaselines(), localSettings()]);
  if (format === "json") {
    return {
      filename: "pre-trade-check.json",
      mime: "application/json",
      content: JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          settings,
          baseline: activeBaseline(baselines),
          baselines,
          checkins,
        },
        null,
        2,
      ),
    };
  }
  const headers = [
    "id", "created_at", "status", "ticker", "direction", "setup_type", "caffeine", "sleep_quality", "calm_focus",
    "rationale", "hr_bpm", "rmssd_ms", "sdnn_ms", "signal_quality", "pitch_hz", "pitch_deviation_pct", "voiced_ratio",
    "pause_count", "pause_ratio", "speaking_pace", "reaction_median_ms", "reaction_sd_ms", "nogo_errors", "ampel",
    "ampel_phase", "outcome", "r_multiple", "pnl", "rule_adherence", "tags", "reflection", "closed_at",
  ];
  const lines = [headers.join(";")];
  for (const row of checkins) {
    lines.push(headers.map((h) => csvCell((row as unknown as Record<string, unknown>)[h])).join(";"));
  }
  return { filename: "pre-trade-check.csv", mime: "text/csv", content: `\uFEFF${lines.join("\n")}` };
}

export async function localApi<T>(path: string, init?: RequestInit): Promise<T> {
  const url = new URL(path, "https://local.app");
  const method = (init?.method ?? "GET").toUpperCase();
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

  if (url.pathname === "/api/me") {
    return { name: "Lokal", simulated: false, stage: "production", owner: "local" } as T;
  }
  if (url.pathname === "/api/settings" && method === "GET") return (await localSettings()) as T;
  if (url.pathname === "/api/settings" && method === "PUT") return (await saveLocalSettings(body)) as T;
  if (url.pathname === "/api/baselines" && method === "GET") {
    const items = await localBaselines();
    return { items, active: activeBaseline(items) } as T;
  }
  if (url.pathname === "/api/baselines" && method === "POST") return (await addLocalBaseline(body)) as T;
  if (url.pathname === "/api/checkins" && method === "GET") {
    let items = await localCheckins();
    const status = url.searchParams.get("status");
    const ticker = url.searchParams.get("ticker");
    const ampel = url.searchParams.get("ampel");
    if (status === "open" || status === "closed") items = items.filter((r) => r.status === status);
    if (ticker) items = items.filter((r) => r.ticker.toLowerCase() === ticker.toLowerCase());
    if (ampel === "green" || ampel === "yellow" || ampel === "red") items = items.filter((r) => r.ampel === ampel);
    const recentTickers = [...new Set((await localCheckins()).map((r) => r.ticker))].slice(0, 8);
    return { items, recentTickers } as T;
  }
  if (url.pathname === "/api/checkins" && method === "POST") return (await addLocalCheckin(body)) as T;
  const patch = url.pathname.match(/^\/api\/checkins\/([^/]+)$/);
  if (patch && method === "PATCH") return (await closeLocalCheckin(decodeURIComponent(patch[1]), body)) as T;
  if (patch && method === "GET") {
    const item = (await localCheckins()).find((r) => r.id === decodeURIComponent(patch[1]));
    if (!item) throw new Error("Check-in nicht gefunden");
    return { item } as T;
  }
  if (url.pathname === "/api/dashboard") return (await localDashboard()) as T;
  throw new Error("Unbekannte lokale Anfrage");
}
