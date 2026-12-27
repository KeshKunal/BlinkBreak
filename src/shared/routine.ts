import type { UserSettings } from "./types";

export function normalizeDomain(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.includes("://") ? value : "https://" + value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    const host = url.hostname.replace(/\.$/, "");
    return /^(?:[a-z0-9-]+\.)*[a-z0-9-]+$/.test(host) ? host : "";
  } catch {
    return "";
  }
}

export function isQuietSite(url: string | undefined, settings: UserSettings): boolean {
  if(!settings.quietSites.length)return false;
  const host = normalizeDomain(url);
  return settings.quietSites.some((site) => host === site || host.endsWith("." + site));
}

// Overnight shifts belong to the weekday on which the shift began.
export function onSchedule(settings: UserSettings, date = new Date()): boolean {
  if (!settings.workHours) return true;
  const { workStart: start, workEnd: end } = settings;
  const time = date.toTimeString().slice(0, 5);
  if (start < end ? time < start || time >= end : time >= end && time < start) return false;
  const day = (date.getDay() + (start > end && time < end ? 6 : 0)) % 7;
  return !settings.weekdaysOnly || (day !== 0 && day !== 6);
}

export function nextWorkStart(settings: UserSettings, date: Date) {
  const next = new Date(date);
  const [hours, minutes] = settings.workStart===settings.workEnd ? [0,0] : settings.workStart.split(":").map(Number);
  next.setHours(hours, minutes, 0, 0);
  if (next <= date) next.setDate(next.getDate() + 1);
  while (settings.weekdaysOnly && [0, 6].includes(next.getDay())) next.setDate(next.getDate() + 1);
  return next.getTime();
}

export function clock(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function duration(seconds: number): string {
  const rest = Math.round(seconds % 60);
  return seconds < 60
    ? rest + "s"
    : Math.floor(seconds / 60) + "m" + (rest ? " " + rest + "s" : "");
}
