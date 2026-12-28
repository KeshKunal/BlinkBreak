import {
  isExtensionRequest,
  type BackgroundResponse,
  type ExtensionRequest,
} from "../shared/messages";
import { MINUTE_MS } from "../shared/defaults";
import {
  loadAppSnapshot,
  loadAppSnapshotForStartup,
  saveAppSnapshot,
  saveTimer,
} from "../shared/storage";
import type { AppSnapshot, TimerState } from "../shared/types";
import { sanitizeSettings } from "../shared/validation";
import { isSensitiveRoute } from "../shared/high-priority-sites";
import { classifyUrl } from "../shared/page-access";
import { detectPresence } from "../shared/presence-detector";
import { detectContext } from "../shared/context-detector";
import { isQuietSite, normalizeDomain, onSchedule, nextWorkStart } from "../shared/routine";
import { ABSENCE_THRESHOLD_MS } from "../shared/heuristics";
import { ContentBridge } from "./content-bridge";
import { DiagnosticsCollector } from "./diagnostics";
import { computeExposureUpdate, isExposureDue } from "./exposure-tracker";
import { assessInterruption } from "./interruption-engine";
import { completeBreakInSnapshot, recoverAppSnapshot, transitionTimer } from "./timer-engine";

const SCHEDULER_ALARM = "blinkbreak-scheduler";

function pageHoldReason(
  context: ReturnType<typeof detectContext>,
  url: string | undefined,
  settings: AppSnapshot["settings"],
) {
  if (isQuietSite(url, settings)) return "Quiet site";
  if (context === "busy") {
    if (!url) return "Protected page";
    const { hostname, pathname } = new URL(url);
    if (hostname.endsWith("twitch.tv") || pathname.startsWith("/live/")) return "Live stream";
    if (
      isSensitiveRoute(pathname) ||
      /(?:stripe|razorpay|mettl|exam|hackerrank|codility|proctoru)\./.test(hostname)
    )
      return "Protected page";
    return "Meeting or presentation";
  }
  if (context === "focused") return "Full screen";
  if (context === "media") return "Video playing";
  return null;
}

export class BlinkBreakController {
  private content = new ContentBridge();
  private diagnostics = new DiagnosticsCollector();
  private operation = Promise.resolve();
  private initialized = false;
  private actionLabel?: string;
  private reportingTab?: number;
  private deviceTime = false;

  register(): void {
    this.content.setDiagnostics(this.diagnostics);

    chrome.runtime.onInstalled.addListener((details) => {
      void this.enqueue(async () => {
        await this.initialize();
        if (details.reason === "install") {
          await chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
        }
      });
    });

    chrome.runtime.onStartup.addListener(() => void this.enqueue(() => this.initialize()));

    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === SCHEDULER_ALARM) {
        this.diagnostics.record({ timestamp: Date.now(), kind: "alarm_fired" });
        void this.enqueue(() => this.onAlarm());
      }
    });

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!isExtensionRequest(message)) {
        sendResponse({ ok: false, error: "Unsupported request" } satisfies BackgroundResponse);
        return false;
      }
      void this.enqueue(() => this.handleRequest(message, sender))
        .then(sendResponse)
        .catch(() =>
          sendResponse({ ok: false, error: "BlinkBreak could not complete that action" }),
        );
      return true;
    });

    chrome.tabs.onActivated.addListener(() => void this.enqueue(() => this.syncActiveTab()));
    chrome.tabs.onUpdated.addListener((_id, change, tab) => {
      if (tab.active && (change.status === "complete" || change.url))
        void this.enqueue(() => this.syncActiveTab());
    });
    chrome.windows.onFocusChanged.addListener(() => void this.enqueue(() => this.syncActiveTab()));
    chrome.tabs.onRemoved.addListener((id) => this.content.forgetTab(id));
    const accessChanged = (change: chrome.permissions.Permissions) =>
      void this.enqueue(async () => {
        if (change.permissions?.includes("idle")) await this.syncDeviceTime();
        if (change.origins?.length || change.permissions?.includes("scripting"))
          await this.content.syncRegistration();
        await this.syncActiveTab();
      });
    chrome.permissions.onAdded.addListener(accessChanged);
    chrome.permissions.onRemoved.addListener(accessChanged);

    this.diagnostics.record({ timestamp: Date.now(), kind: "worker_started" });
    void this.enqueue(() => this.initialize());
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.operation.then(task, task);
    this.operation = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async syncDeviceTime() {
    this.deviceTime = await chrome.permissions
      .contains({ permissions: ["idle"] })
      .catch(() => false);
  }

  private async initialize(): Promise<void> {
    if (this.initialized) return;
    await Promise.all([this.content.syncRegistration(), this.syncDeviceTime()]);
    const now = Date.now();
    const startup = await loadAppSnapshotForStartup(now);
    const state = recoverAppSnapshot(startup.state, now);
    if (startup.needsPersistence || state !== startup.state) await saveAppSnapshot(state);
    await this.syncRuntime(state);
    this.initialized = true;
    if (state.timer.status === "break_active" || state.timer.status === "break_due")
      await this.syncActiveTab();
  }

  private async foreground() {
    const win = await chrome.windows.getLastFocused().catch(() => undefined);
    if (!win?.focused || win.state === "minimized" || win.id === undefined) return;
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id }).catch(() => []);
    return tab;
  }

  private async handleRequest(
    message: ExtensionRequest,
    sender: chrome.runtime.MessageSender,
  ): Promise<BackgroundResponse> {
    if (!this.initialized) await this.initialize();
    if (message.type === "GET_MUSIC") {
      const response = await fetch(chrome.runtime.getURL("still.opus"));
      if (!response.ok) return { ok: false, error: "Music unavailable" };
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { ok: true, music: btoa(binary) };
    }
    if (message.type === "GET_DIAGNOSTICS")
      return { ok: true, diagnostics: this.diagnostics.summarize() };
    const state = await loadAppSnapshot();
    const { timer, settings } = state;
    const now = Date.now();
    const trackingEnabled = this.content.enabled && settings.smartInterruptionEnabled;
    switch (message.type) {
      case "GET_APP_STATE": {
        if (!this.content.enabled || !sender.url?.endsWith("/popup.html"))
          return { ok: true, state };
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const { snapshot, access } = await this.content.getSnapshot(tab);
        const context = detectContext(snapshot, tab?.url, "counting", access, settings.pauseVideo);
        const reason =
          (snapshot?.sensitive ? "Protected field" : pageHoldReason(context, tab?.url, settings)) ??
          (!snapshot
            ? "Toolbar only on this page"
            : snapshot.canPauseVideo
              ? "Video pauses during breaks"
              : null);
        return { ok: true, state, page: { host: normalizeDomain(tab?.url), reason } };
      }
      case "CONTENT_HELLO": {
        if (sender.tab?.id === undefined) return { ok: false, error: "Missing tab" };
        const id = sender.tab.id;
        this.content.noteReady(id, message.instanceId, classifyUrl(sender.tab.url));
        if (sender.tab.active && ["break_due", "break_active"].includes(timer.status))
          await this.syncActiveTab();
        return {
          ok: true,
          trackingEnabled,
          reportingEnabled:
            this.content.enabled && timer.status === "waiting_for_pause" && sender.tab.active,
        };
      }
      case "ACTIVITY_UPDATE": {
        if (
          this.content.enabled &&
          timer.status === "waiting_for_pause" &&
          sender.tab?.id !== undefined &&
          (await this.foreground())?.id === sender.tab.id
        )
          await this.evaluate(state);
        return { ok: true };
      }
      case "SYNC_SITE_ACCESS":
        await this.content.syncRegistration();
        await this.syncActiveTab();
        return { ok: true, state };
      case "UPDATE_SETTINGS": {
        state.settings = sanitizeSettings({ ...settings, ...message.patch });
        if (settings.breakIntervalMinutes !== state.settings.breakIntervalMinutes) {
          state.timer = transitionTimer(timer, { type: "INTERVAL_CHANGED" }, state.settings, now);
        }
        if (
          this.content.enabled &&
          settings.smartInterruptionEnabled !== state.settings.smartInterruptionEnabled
        ) {
          await this.content.broadcastTracking(state.settings.smartInterruptionEnabled);
        }
        await saveAppSnapshot(state);
        if (
          ["break_due", "waiting_for_pause"].includes(state.timer.status) ||
          "workHours" in message.patch ||
          "workStart" in message.patch ||
          "workEnd" in message.patch ||
          "weekdaysOnly" in message.patch
        ) {
          await this.evaluate(state);
        } else {
          await this.syncRuntime(state);
        }
        return { ok: true, state };
      }
      case "START_SESSION":
        state.timer = transitionTimer(timer, { type: "SESSION_RESET" }, settings, now);
        break;
      case "SKIP_BREAK":
        if (!["break_active", "break_due", "waiting_for_pause"].includes(timer.status))
          return { ok: true, state };
        state.timer = transitionTimer(timer, { type: "SESSION_RESET" }, settings, now);
        break;
      case "PAUSE_TIMER":
        state.timer = transitionTimer(
          timer,
          { type: "PAUSE", minutes: message.minutes },
          settings,
          now,
        );
        break;
      case "RESUME_TIMER":
        if (timer.status === "paused") state.stats.focusSessions++;
        state.timer = transitionTimer(timer, { type: "RESUME" }, settings, now);
        break;
      case "TAKE_BREAK_NOW":
      case "START_BREAK": {
        if (message.type === "START_BREAK" && timer.status !== "break_due")
          return { ok: true, state };
        if (timer.status === "break_active" || timer.status === "paused")
          return { ok: true, state };
        const tab = await this.foreground();
        if (sender.tab && message.type === "START_BREAK" && sender.tab.id !== tab?.id)
          return { ok: false, error: "Return to the reminder tab." };
        state.timer = transitionTimer(timer, { type: "START_BREAK" }, settings, now);
        // The popup itself is a break surface even on restricted pages.
        const shown = await this.content.show(state, tab);
        if (!shown && message.type === "START_BREAK")
          return { ok: false, error: "Open BlinkBreak to start your break." };
        break;
      }
      case "DEFER_BREAK":
        if (!["break_active", "break_due", "waiting_for_pause"].includes(timer.status))
          return { ok: true, state };
        state.timer = transitionTimer(
          timer,
          { type: "DEFER", minutes: message.minutes },
          settings,
          now,
        );
        state.stats.deferred++;
        break;
      case "COMPLETE_BREAK":
        return { ok: true, state: await this.complete(state) };
      case "GET_ACTIVITY_SNAPSHOT":
        return { ok: false, error: "Activity snapshots are provided by page contexts" };
    }
    await saveAppSnapshot(state);
    await this.syncRuntime(state);
    return { ok: true, state };
  }

  private async complete(state: AppSnapshot) {
    const { timer, settings } = state;
    if (timer.status !== "break_active" || timer.activeBreakStartedAt === null) return state;
    const duration = timer.activeDuration ?? settings.breakDurationSeconds;
    const end = timer.activeBreakStartedAt + duration * 1000;
    if (Date.now() < end) {
      await this.schedule(state);
      return state;
    }
    const completed = completeBreakInSnapshot(state, duration, end);
    await saveAppSnapshot(completed);
    // The surface finishes its chime and acknowledgement on its own clock.
    this.content.releaseSurface();
    await this.syncRuntime(completed);
    return completed;
  }

  private async onAlarm() {
    const state = await loadAppSnapshot();
    if (state.timer.status === "paused") {
      if (state.timer.resumeAt && state.timer.resumeAt <= Date.now()) {
        state.timer = transitionTimer(state.timer, { type: "RESUME" }, state.settings);
        await saveTimer(state.timer);
      }
      return this.syncRuntime(state);
    }
    if (state.timer.status === "break_active") {
      await this.complete(state);
      return;
    }
    await this.evaluate(state);
  }

  private async evaluate(state: AppSnapshot) {
    const { settings, timer } = state;
    if (timer.status === "paused" || timer.status === "break_active")
      return this.syncRuntime(state);
    const now = Date.now();
    const tab = await this.foreground();
    const outside = !onSchedule(settings, new Date(now));
    // Reuse the existing sample. No extra alarm, native helper or window titles.
    const [device, { snapshot, access }] = await Promise.all([
      this.deviceTime && !outside ? chrome.idle?.queryState(60).catch(() => undefined) : undefined,
      this.content.getSnapshot(outside ? undefined : tab),
    ]);
    const context = detectContext(snapshot, tab?.url, timer.status, access, settings.pauseVideo);
    const smart = this.content.enabled && settings.smartInterruptionEnabled;
    const presence =
      outside || device === "locked" || snapshot?.pageVisible === false
        ? "absent"
        : device === "active"
          ? "present"
          : !tab
            ? "absent"
            : smart && snapshot
              ? detectPresence(
                  now,
                  timer.exposureLastSampledAt,
                  timer.lastPresenceConfirmedAt,
                  snapshot,
                )
              : "present";
    this.diagnostics.noteContext(context);
    this.diagnostics.notePresence(presence);
    this.diagnostics.setActiveTab(tab?.id);
    const update = computeExposureUpdate(timer, presence, now, settings);
    const next = transitionTimer(timer, { type: "EXPOSURE_UPDATE", update }, settings, now);
    next.holdReason = null;
    state.timer = next;

    if (
      outside ||
      now - timer.exposureLastSampledAt >= ABSENCE_THRESHOLD_MS ||
      presence === "long_absence" ||
      (presence === "absent" && now - timer.lastPresenceConfirmedAt >= ABSENCE_THRESHOLD_MS)
    ) {
      state.timer = transitionTimer(next, { type: "SESSION_RESET" }, settings, now);
      state.timer.holdReason = outside
        ? "Outside work hours"
        : presence === "absent"
          ? "Away from browser"
          : null;
      state.timer.presenceState = outside || presence === "absent" ? "absent" : "present";
    } else if (timer.holdReason === "Outside work hours") {
      state.timer = transitionTimer(next, { type: "SESSION_RESET" }, settings, now);
    } else if (presence === "absent" || !isExposureDue(next)) {
      next.maxDeferralStartedAt = null;
      next.status = next.breakDeferredUntil ? "deferred" : "counting";
      if (presence === "absent") next.holdReason = "Away from browser";
    } else if (!tab) {
      // A due break stays pending outside Chrome. Never credit an unseen
      // break or interrupt an unknown desktop task.
      state.timer = transitionTimer(
        transitionTimer(next, { type: "DUE" }, settings, now),
        {
          type: "WAIT_FOR_PAUSE",
          delayMs: MINUTE_MS,
          reason: "Waiting for Chrome",
          activityOnly: false,
        },
        settings,
        now,
      );
    } else {
      const decision = assessInterruption(
        {
          presence,
          context,
          snapshot: smart && !(settings.pauseVideo && snapshot?.canPauseVideo) ? snapshot : null,
          sensitivity: settings.sensitivity,
          maxDeferralStartedAt: timer.maxDeferralStartedAt,
          returnGraceExpirationAt: timer.returnGraceExpirationAt,
        },
        now,
      );
      this.diagnostics.recordDecision(decision);
      let blocked = snapshot?.sensitive
        ? "Protected field"
        : pageHoldReason(context, tab?.url, settings);
      let activityOnly = false;
      if (!this.content.enabled || (!snapshot && access !== "injectable"))
        blocked = "Toolbar reminder";
      else if (!snapshot) blocked = "Page unavailable · retrying";
      else if (!blocked && !snapshot.windowFocused) blocked = "Waiting for page focus";
      else if (!blocked && decision.action !== "show_break") {
        // Using the page while a prompt is open must not dismiss it.
        if (decision.action !== "wait_for_pause") blocked = "Returning to work";
        else if (timer.status !== "break_due") {
          blocked = "Waiting for a pause";
          activityOnly = true;
        }
      }
      if (
        this.content.enabled &&
        (!blocked || activityOnly) &&
        (await this.content.backgroundCall(tab?.id))
      ) {
        blocked = "Call in another tab";
        activityOnly = false;
      }
      let delivered = false;
      if (!blocked && (await this.foreground())?.id === tab?.id) {
        state.timer = settings.promptFirst
          ? {
              ...next,
              status: "break_due",
              maxDeferralStartedAt: null,
              nextEvaluationAt: now + MINUTE_MS,
            }
          : transitionTimer(next, { type: "START_BREAK" }, settings, now);
        delivered = await this.content.show(state, tab);
      }
      if (!delivered) {
        const evaluating = transitionTimer(next, { type: "DUE" }, settings, now);
        state.timer = transitionTimer(
          evaluating,
          {
            type: "WAIT_FOR_PAUSE",
            delayMs: decision.nextEvaluationMs,
            reason: blocked ?? "Page unavailable · retrying",
            activityOnly,
          },
          settings,
          now,
        );
      }
    }
    await saveTimer(state.timer);
    await this.syncRuntime(state);
  }

  private async syncActiveTab() {
    const tab = await this.foreground();
    this.diagnostics.setActiveTab(tab?.id);
    if (tab?.id !== undefined) await this.content.ensureOnTab(tab.id, tab.url);
    const state = await loadAppSnapshot();
    if (state.timer.status === "break_active") {
      if (await this.content.backgroundCall(tab?.id)) await this.content.hideSurface();
      else await this.content.show(state, tab);
    } else if (
      ["break_due", "waiting_for_pause"].includes(state.timer.status) ||
      (state.timer.holdReason === "Away from browser" && tab)
    ) {
      await this.evaluate(state);
    }
  }

  private async schedule({ timer, settings }: AppSnapshot) {
    const now = Date.now();
    let when: number | null;
    switch (timer.status) {
      case "paused":
        when = timer.resumeAt;
        break;
      case "break_active":
        when =
          (timer.activeBreakStartedAt ?? now) +
          (timer.activeDuration ?? settings.breakDurationSeconds) * 1000;
        break;
      case "break_due":
      case "waiting_for_pause":
        when = Math.min(timer.nextEvaluationAt ?? now + MINUTE_MS, now + MINUTE_MS);
        break;
      case "evaluating":
        when = now;
        break;
      default:
        // Sample well within both the absence threshold and the five-minute
        // credit cap. Never push an existing sample later on a worker wake.
        when =
          timer.presenceState === "absent"
            ? timer.exposureLastSampledAt + MINUTE_MS
            : Math.min(timer.nextBreakDueAt, timer.exposureLastSampledAt + MINUTE_MS);
    }
    if (timer.holdReason === "Outside work hours" && !onSchedule(settings, new Date(now)))
      when = nextWorkStart(settings, new Date(now));
    const existing = await chrome.alarms.get(SCHEDULER_ALARM);
    if (when === null) {
      if (existing) await chrome.alarms.clear(SCHEDULER_ALARM);
      return;
    }
    if (
      !existing ||
      (Math.abs(existing.scheduledTime - when) > 1000 &&
        !(existing.scheduledTime >= now && existing.scheduledTime <= when && when <= now + 30000))
    ) {
      await chrome.alarms.create(SCHEDULER_ALARM, { when: Math.max(now + 500, when) });
    }
  }

  private async syncRuntime(state: AppSnapshot) {
    const { timer } = state;
    this.diagnostics.noteTimer(timer);
    await Promise.all([
      this.schedule(state),
      this.updateAction(timer),
      !["break_due", "break_active"].includes(timer.status)
        ? this.content.hideSurface()
        : undefined,
      this.syncReporting(timer.status === "waiting_for_pause"),
    ]);
  }

  private async syncReporting(enabled: boolean) {
    const previous = this.reportingTab;
    const next = enabled && this.content.enabled ? (await this.foreground())?.id : undefined;
    if (previous === next) return;
    this.reportingTab = next;
    if (previous !== undefined) await this.content.setPauseReportingOnTab(previous, false);
    if (next !== undefined) await this.content.setPauseReportingOnTab(next, true);
  }

  private async updateAction(timer: TimerState) {
    const due = ["break_due", "waiting_for_pause"].includes(timer.status);
    const badge =
      timer.status === "paused"
        ? "II"
        : timer.status === "waiting_for_pause" && timer.holdReason !== "Toolbar reminder"
          ? "…"
          : due
            ? "Rest"
            : timer.status === "break_active"
              ? "•"
              : "";
    const label =
      timer.holdReason ??
      (timer.status === "paused"
        ? "Paused"
        : due
          ? "Break ready"
          : timer.status === "break_active"
            ? "Break in progress"
            : "");
    const key = badge + ":" + label;
    if (this.actionLabel === key) return;
    await Promise.all([
      chrome.action.setBadgeText({ text: badge }),
      chrome.action.setBadgeBackgroundColor({ color: "#563fa5" }),
      chrome.action.setTitle({ title: label ? "BlinkBreak · " + label : "BlinkBreak" }),
    ]);
    this.actionLabel = key;
  }
}
