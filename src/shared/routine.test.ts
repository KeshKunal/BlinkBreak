import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";
import { isQuietSite, nextWorkStart, onSchedule } from "./routine";
import { sanitizeSettings } from "./validation";

describe("work hours and quiet sites", () => {
  it("includes the start, excludes the end and handles overnight Friday shifts", () => {
    const hours = {
      ...DEFAULT_SETTINGS,
      workHours: true,
      workStart: "22:00",
      workEnd: "06:00",
      weekdaysOnly: true,
    };
    expect(onSchedule(hours, new Date(2026, 2, 6, 22))).toBe(true);
    expect(onSchedule(hours, new Date(2026, 2, 7, 5))).toBe(true);
    expect(onSchedule(hours, new Date(2026, 2, 7, 6))).toBe(false);
    expect(onSchedule(hours, new Date(2026, 2, 8, 5))).toBe(false);
    expect(nextWorkStart(hours, new Date(2026, 2, 7, 6))).toBe(new Date(2026, 2, 9, 22).getTime());
  });
  it("stores hostnames only and matches subdomain boundaries", () => {
    const settings = sanitizeSettings({
      quietSites: [
        "https://Example.org:8080/doc?secret=1",
        "example.org",
        "bad host",
        "file:///a",
        false,
      ],
    });
    expect(settings.quietSites).toEqual(["example.org"]);
    expect(isQuietSite("https://sub.example.org", settings)).toBe(true);
    expect(isQuietSite("https://badexample.org", settings)).toBe(false);
    expect(isQuietSite("https://example.org.example.net", settings)).toBe(false);
  });
});
