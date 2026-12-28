import type { ActivitySnapshot, AppSnapshot, DiagnosticSummary, UserSettings } from "./types";

export type ExtensionRequest =
  | { type: "GET_APP_STATE" }
  | { type: "GET_DIAGNOSTICS" }
  | { type: "GET_MUSIC" }
  | { type: "CONTENT_HELLO"; instanceId: string }
  | { type: "UPDATE_SETTINGS"; patch: Partial<UserSettings> }
  | { type: "SYNC_SITE_ACCESS" }
  | { type: "START_SESSION" }
  | { type: "PAUSE_TIMER"; minutes?: number }
  | { type: "SKIP_BREAK" }
  | { type: "RESUME_TIMER" }
  | { type: "TAKE_BREAK_NOW" }
  | { type: "START_BREAK" }
  | { type: "COMPLETE_BREAK"; elapsedSeconds: number }
  | { type: "DEFER_BREAK"; minutes: number }
  | { type: "ACTIVITY_UPDATE" }
  | { type: "GET_ACTIVITY_SNAPSHOT" };

export interface PageInfo {
  host: string;
  reason: string | null;
}

export type BackgroundResponse =
  | {
      ok: true;
      state?: AppSnapshot;
      page?: PageInfo;
      music?: string;
      diagnostics?: DiagnosticSummary;
      trackingEnabled?: boolean;
      reportingEnabled?: boolean;
    }
  | { ok: false; error: string };

export type ContentCommand =
  | { type: "PING_CONTENT" }
  | { type: "CHECK_CALL" }
  | { type: "SHOW_REMINDER"; state: AppSnapshot }
  | { type: "SHOW_ACTIVE_BREAK"; state: AppSnapshot }
  | { type: "SET_ACTIVITY_TRACKING"; enabled: boolean }
  | { type: "SET_PAUSE_REPORTING"; enabled: boolean }
  | { type: "HIDE_BREAK_UI" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isActivitySnapshot(value: unknown): value is ActivitySnapshot {
  if (!isRecord(value)) return false;
  const numeric = [
    "capturedAt",
    "pageLoadedAt",
    "lastInteractionAt",
    "lastKeyboardAt",
    "lastPointerAt",
    "lastScrollAt",
    "lastClickAt",
    "interactionsIn30Seconds",
    "keyboardEventsIn30Seconds",
  ];
  const boolean = ["pageVisible", "windowFocused", "fullscreen", "mediaPlaying"];
  return (
    numeric.every((key) => typeof value[key] === "number" && Number.isFinite(value[key])) &&
    boolean.every((key) => typeof value[key] === "boolean")
  );
}

export function isExtensionRequest(value: unknown): value is ExtensionRequest {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "GET_APP_STATE":
    case "GET_MUSIC":
    case "GET_DIAGNOSTICS":
    case "SKIP_BREAK":
    case "RESUME_TIMER":
    case "TAKE_BREAK_NOW":
    case "START_BREAK":
    case "GET_ACTIVITY_SNAPSHOT":
    case "SYNC_SITE_ACCESS":
    case "START_SESSION":
      return true;
    case "PAUSE_TIMER":
      return (
        value.minutes === undefined ||
        (typeof value.minutes === "number" && [15, 30, 60, 120].includes(value.minutes))
      );
    case "CONTENT_HELLO":
      return typeof value.instanceId === "string" && value.instanceId.length > 0;
    case "UPDATE_SETTINGS":
      return isRecord(value.patch);
    case "DEFER_BREAK":
      return (
        typeof value.minutes === "number" &&
        Number.isInteger(value.minutes) &&
        value.minutes >= 1 &&
        value.minutes <= 30
      );
    case "COMPLETE_BREAK":
      return (
        typeof value.elapsedSeconds === "number" &&
        Number.isFinite(value.elapsedSeconds) &&
        value.elapsedSeconds >= 0 &&
        value.elapsedSeconds <= 300
      );
    case "ACTIVITY_UPDATE":
      return true;
    default:
      return false;
  }
}

export function hasExtensionContext(): boolean {
  try {
    return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

export async function sendRequest(message: ExtensionRequest): Promise<BackgroundResponse> {
  return (await chrome.runtime.sendMessage(message)) as BackgroundResponse;
}
