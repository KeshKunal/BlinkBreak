import { afterEach, describe, expect, it, vi } from "vitest";
import { BlinkBreakController } from "./controller";
import { DEFAULT_SETTINGS, MINUTE_MS } from "../shared/defaults";
import type { BackgroundResponse, ExtensionRequest } from "../shared/messages";
import type { UserSettings } from "../shared/types";

function runtime(options: Partial<UserSettings> = {}, access = false, deviceTime = false) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 2, 2, 9));
  const data: Record<string, unknown> = { settings: { ...DEFAULT_SETTINGS, ...options } };
  let alarm: { name: string; scheduledTime: number } | undefined;
  let fire: (alarm: { name: string }) => void;
  let message: (
    m: ExtensionRequest,
    sender: object,
    respond: (r: BackgroundResponse) => void,
  ) => void;
  const unused = { addListener: vi.fn() };
  const tab = { id: 7, url: "https://example.org", active: true };
  const page = {
    plays: false,
    accept: true,
    focused: true,
    typing: false,
    device: "active",
    minimized: false,
  };
  const send = vi.fn(async (_id: number, m: { type: string }) => {
    if (m.type === "PING_CONTENT") return { ready: true };
    if (m.type === "GET_ACTIVITY_SNAPSHOT")
      return {
        capturedAt: Date.now(),
        pageLoadedAt: Date.now() - MINUTE_MS,
        lastInteractionAt: page.typing ? Date.now() : Date.now() - 30000,
        lastKeyboardAt: page.typing ? Date.now() : 0,
        lastPointerAt: 0,
        lastScrollAt: 0,
        lastClickAt: 0,
        interactionsIn30Seconds: 0,
        keyboardEventsIn30Seconds: 0,
        pageVisible: true,
        windowFocused: true,
        fullscreen: false,
        mediaPlaying: page.plays,
      };
    return page.accept;
  });
  vi.stubGlobal("chrome", {
    runtime: {
      onInstalled: unused,
      onStartup: unused,
      onMessage: {
        addListener: (fn: typeof message) => {
          message = fn;
        },
      },
    },
    storage: {
      local: {
        get: async () => structuredClone(data),
        set: async (update: object) => Object.assign(data, structuredClone(update)),
      },
    },
    scripting: { getRegisteredContentScripts: async () => (access ? [{}] : []) },
    permissions: {
      contains: async (p: chrome.permissions.Permissions) =>
        p.permissions?.includes("idle") ? deviceTime : access,
      onAdded: unused,
      onRemoved: unused,
    },
    idle: { queryState: vi.fn(async () => page.device) },
    alarms: {
      onAlarm: {
        addListener: (fn: typeof fire) => {
          fire = fn;
        },
      },
      create: async (name: string, { when }: { when: number }) => {
        alarm = { name, scheduledTime: when };
      },
      get: async () => alarm,
      clear: async () => {
        alarm = undefined;
      },
    },
    tabs: {
      onActivated: unused,
      onUpdated: unused,
      onRemoved: unused,
      query: async () => [tab],
      sendMessage: send,
    },
    windows: {
      onFocusChanged: unused,
      getLastFocused: async () => ({
        id: 1,
        focused: page.focused,
        state: page.minimized ? "minimized" : "normal",
      }),
    },
    action: { setTitle: vi.fn(), setBadgeText: vi.fn(), setBadgeBackgroundColor: vi.fn() },
  });
  const request = async (m: ExtensionRequest = { type: "GET_APP_STATE" }) => {
    const result = await new Promise<BackgroundResponse>((resolve) => message(m, {}, resolve));
    if (!result.ok || !result.state) throw Error(JSON.stringify(result));
    return result.state;
  };
  const restart = () => new BlinkBreakController().register();
  restart();
  const step = async (cold = false) => {
    if (!alarm) throw Error("Missing scheduler alarm");
    const { name, scheduledTime } = alarm;
    alarm = undefined;
    vi.setSystemTime(scheduledTime);
    if (cold) restart();
    fire({ name });
    return request();
  };
  return { request, step, restart, page, tab, send, deadline: () => alarm?.scheduledTime };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("scheduler and extension event integration", () => {
  it("reaches a toolbar reminder after the advertised interval even across worker restarts", async () => {
    const { request, step, deadline } = runtime();
    const initial = await request();
    expect(deadline()).toBe(Date.now() + MINUTE_MS);
    for (let i = 1; i <= 15; i++) {
      const { timer } = await step(true);
      expect(timer.exposureAccumulatedMs).toBe(i * MINUTE_MS);
      if (i < 15) expect(timer.status).toBe("counting");
      else expect(timer.holdReason).toBe("Toolbar reminder");
    }
    expect(Date.now()).toBe(initial.timer.nextBreakDueAt);
  });

  it("avoids badge rewrites and reporting messages on ordinary samples", async () => {
    const { request, step, send } = runtime({}, true);
    await request();
    await step();
    await step();
    expect(chrome.action.setBadgeText).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.filter(([, m]) => m.type === "SET_PAUSE_REPORTING")).toHaveLength(0);
  });

  it("snoozes for the selected duration and cannot earn a completion by ending early", async () => {
    const { request, step } = runtime();
    await request({ type: "TAKE_BREAK_NOW" });
    await request({ type: "DEFER_BREAK", minutes: 2 });
    expect((await step(true)).timer.status).toBe("deferred");
    const ready = await step(true);
    expect(ready.timer.status).toBe("waiting_for_pause");
    expect(ready.stats.deferred).toBe(1);
    await request({ type: "TAKE_BREAK_NOW" });
    expect((await request({ type: "COMPLETE_BREAK", elapsedSeconds: 120 })).timer.status).toBe(
      "break_active",
    );
    const skip = await request({ type: "SKIP_BREAK" });
    expect(skip.stats.completed).toBe(0);
    expect(skip.timer.exposureGoalMs).toBe(15 * MINUTE_MS);
  });

  it("resumes a timed pause after restart and preserves unsampled time", async () => {
    const { step, request, deadline } = runtime();
    await request();
    vi.setSystemTime(Date.now() + 25000);
    await request({ type: "PAUSE_TIMER", minutes: 30 });
    expect(deadline()).toBe(Date.now() + 30 * MINUTE_MS);
    const { timer } = await step(true);
    expect(timer.status).toBe("counting");
    expect(timer.nextBreakDueAt - Date.now()).toBe(15 * MINUTE_MS - 25000);
    expect(timer.exposureAccumulatedMs).toBe(25000);
  });

  it("does not change the length of an active break when settings change", async () => {
    const { request, step } = runtime();
    await request({ type: "TAKE_BREAK_NOW" });
    await request({ type: "UPDATE_SETTINGS", patch: { breakDurationSeconds: 90 } });
    const state = await step(true);
    expect(state.stats.completed).toBe(1);
    expect(state.stats.totalBreakSeconds).toBe(20);
    expect((await request({ type: "COMPLETE_BREAK", elapsedSeconds: 20 })).stats.completed).toBe(1);
  });

  it("holds through protected sites, playback and typing before offering a non-modal prompt", async () => {
    const { request, step, page, tab } = runtime(
      { promptFirst: true, smartInterruptionEnabled: true, breakIntervalMinutes: 5 },
      true,
    );
    await request();
    tab.url = "https://meet.google.com/room";
    for (let i = 0; i < 4; i++) await step();
    expect((await step()).timer.holdReason).toBe("Meeting or presentation");
    tab.url = "https://example.org";
    page.plays = true;
    expect((await step()).timer.holdReason).toBe("Video playing");
    page.plays = false;
    page.typing = true;
    expect((await step()).timer.holdReason).toBe("Waiting for a pause");
    page.typing = false;
    expect((await step()).timer.status).toBe("break_due");
    expect((await step(true)).stats.completed).toBe(0);
    expect((await request({ type: "START_BREAK" })).timer.status).toBe("break_active");
  });

  it.each([
    ["low", 30],
    ["balanced", 60],
    ["high", 90],
  ] as const)(
    "limits %s timing to %i seconds of continuous typing across worker restarts",
    async (sensitivity, seconds) => {
      const { request, step, page, deadline, tab } = runtime(
        { breakIntervalMinutes: 5, smartInterruptionEnabled: true, sensitivity },
        true,
      );
      page.typing = true;
      tab.url = "https://app.slack.com/client/abc/xyz";
      await request();
      for (let i = 0; i < 5; i++) await step(true);
      const started = Date.now();
      const limit = started + seconds * 1000;
      for (let i = 0; i < 5; i++) {
        const { timer } = await request();
        if (timer.status === "break_active") break;
        expect(timer.maxDeferralStartedAt).toBe(started);
        expect(deadline()).toBeLessThanOrEqual(limit);
        await step(true);
      }
      expect((await request()).timer.status).toBe("break_active");
      expect(Date.now()).toBe(limit);
    },
  );

  it("never spends the typing grace period inside a call, quiet site or checkout", async () => {
    const { request, step, page, tab } = runtime(
      { breakIntervalMinutes: 5, smartInterruptionEnabled: true, quietSites: ["quiet.test"] },
      true,
    );
    page.typing = true;
    await request();
    for (let i = 0; i < 5; i++) await step();
    for (const host of ["meet.google.com/meeting", "quiet.test", "store.test/checkout"]) {
      tab.url = "https://" + host;
      for (let i = 0; i < 3; i++) {
        const { timer } = await step(true);
        expect(timer.status).toBe("waiting_for_pause");
        expect(timer.maxDeferralStartedAt).toBeNull();
      }
    }
    tab.url = "https://example.org/";
    expect((await step()).timer.maxDeferralStartedAt).toBe(Date.now());
    page.typing = false;
    expect((await step()).timer.status).toBe("break_active");
  });

  it("keeps Ask first optional even after continuous scrolling or typing", async () => {
    const { request, step, page } = runtime(
      {
        promptFirst: true,
        breakIntervalMinutes: 5,
        smartInterruptionEnabled: true,
        sensitivity: "low",
      },
      true,
    );
    page.typing = true;
    await request();
    for (let i = 0; i < 5; i++) await step();
    expect((await step()).timer.status).toBe("break_due");
    expect((await step()).timer.status).toBe("break_due");
    expect((await request()).stats.completed).toBe(0);
  });

  it("requires actual delivery before auto-starting", async () => {
    const { page, step, request } = runtime({ breakIntervalMinutes: 5 }, true);
    page.accept = false;
    await request();
    for (let i = 0; i < 4; i++) await step();
    expect((await step()).timer.status).toBe("waiting_for_pause");
    page.accept = true;
    expect((await step()).timer.status).toBe("break_active");
    expect((await step()).stats.completed).toBe(1);
  });

  it("uses the next local start for off-hours and starts with fresh exposure", async () => {
    const { request, deadline, step } = runtime({ workHours: true, workStart: "10:00" });
    await request();
    expect((await step()).timer.holdReason).toBe("Outside work hours");
    expect(deadline()).toBe(new Date(2026, 2, 2, 10).getTime());
    const { timer } = await step();
    expect(timer.exposureAccumulatedMs).toBe(0);
    expect(timer.holdReason).toBeNull();
  });
  it("counts other active apps only with permission and never shows an unseen break", async () => {
    const { request, step, page, send, tab } = runtime({ breakIntervalMinutes: 5 }, true, true);
    await request();
    page.focused = false;
    for (let i = 0; i < 5; i++) await step(true);
    const waiting = await request();
    expect(waiting.timer.holdReason).toBe("Waiting for Chrome");
    expect(waiting.stats.completed).toBe(0);
    expect(chrome.idle.queryState).toHaveBeenCalledTimes(5);
    expect(send.mock.calls.some(([, m]) => m.type === "SHOW_ACTIVE_BREAK")).toBe(false);
    page.focused = true;
    tab.url = "https://meet.google.com/room";
    expect((await step()).timer.holdReason).toBe("Meeting or presentation");
    tab.url = "https://example.org";
    expect((await step()).timer.status).toBe("break_active");
  });

  it("holds a due break when Chrome reports a minimized window as focused", async () => {
    const { request, step, page } = runtime({ breakIntervalMinutes: 5 }, true, true);
    await request();
    page.minimized = true;
    for (let i = 0; i < 5; i++) await step();
    expect((await request()).timer.holdReason).toBe("Waiting for Chrome");
    page.minimized = false;
    expect((await step()).timer.status).toBe("break_active");
  });

  it("does not credit idle time away or a locked screen", async () => {
    const { request, step, page } = runtime({}, true, true);
    await request();
    page.focused = false;
    page.device = "idle";
    expect((await step()).timer.exposureAccumulatedMs).toBe(0);
    page.focused = true;
    page.device = "locked";
    expect((await step()).timer.exposureAccumulatedMs).toBe(0);
  });

  it("does not rack up time while the browser is in the background", async () => {
    const { page, step, request } = runtime();
    await request();
    await step();
    page.focused = false;
    for (let i = 0; i < 10; i++) await step();
    page.focused = true;
    expect((await step()).timer.exposureAccumulatedMs).toBeLessThanOrEqual(MINUTE_MS);
    expect(chrome.idle.queryState).not.toHaveBeenCalled();
  });
});
