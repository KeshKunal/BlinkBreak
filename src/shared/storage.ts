import { DEFAULT_SETTINGS, localDateKey } from "./defaults";
import type { AppSnapshot, DailyStats, TimerState, UserSettings } from "./types";
import { sanitizeSettings, sanitizeStats, sanitizeTimer } from "./validation";

export const STORAGE_KEYS = {
  settings: "settings",
  timer: "timer",
  stats: "stats",
  history: "history",
} as const;

function storageArea(): chrome.storage.StorageArea {
  if (!globalThis.chrome?.storage?.local) {
    throw new Error("Extension storage is unavailable");
  }
  return chrome.storage.local;
}

async function readAppSnapshot(now: number): Promise<{
  state: AppSnapshot;
  stored: Record<string, unknown>;
}> {
  const stored = await storageArea().get(Object.values(STORAGE_KEYS));
  const settings = sanitizeSettings(stored[STORAGE_KEYS.settings] ?? DEFAULT_SETTINGS);
  const timer = sanitizeTimer(stored[STORAGE_KEYS.timer], settings, now);
  const stats = sanitizeStats(stored[STORAGE_KEYS.stats], new Date(now));
  const past = Array.isArray(stored.history) ? stored.history : [];
  const history: DailyStats[] = [];
  for (let i = 6; i > 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const key = localDateKey(date);
    const entry = [stored.stats, ...past].find((row) => row?.date === key);
    if (entry) history.push(sanitizeStats(entry, date));
  }
  return { state: { settings, timer, stats, history }, stored };
}

export async function loadAppSnapshot(now = Date.now()): Promise<AppSnapshot> {
  return (await readAppSnapshot(now)).state;
}

export async function loadAppSnapshotForStartup(now = Date.now()): Promise<{
  state: AppSnapshot;
  needsPersistence: boolean;
}> {
  const { state, stored } = await readAppSnapshot(now);
  // Chrome may return object keys in a different order after worker sleep.
  const canonical = (value: unknown): string =>
    JSON.stringify(value, (_key, entry) =>
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
        : entry,
    );
  const needsPersistence =
    canonical(stored.settings) !== canonical(state.settings) ||
    canonical(stored.history ?? []) !== canonical(state.history) ||
    canonical(stored.timer) !== canonical(state.timer) ||
    canonical(stored.stats) !== canonical(state.stats);
  return { state, needsPersistence };
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  await storageArea().set({ [STORAGE_KEYS.settings]: sanitizeSettings(settings) });
}

export async function saveTimer(timer: TimerState): Promise<void> {
  await storageArea().set({ [STORAGE_KEYS.timer]: timer });
}

export async function saveStats(stats: DailyStats): Promise<void> {
  await storageArea().set({ [STORAGE_KEYS.stats]: stats });
}

export async function saveAppSnapshot(snapshot: AppSnapshot): Promise<void> {
  await storageArea().set({
    [STORAGE_KEYS.settings]: snapshot.settings,
    [STORAGE_KEYS.timer]: snapshot.timer,
    [STORAGE_KEYS.stats]: snapshot.stats,
    [STORAGE_KEYS.history]: snapshot.history ?? [],
  });
}
