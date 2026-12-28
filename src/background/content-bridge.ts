/**
 * content-bridge.ts
 *
 * Manages optional content-script injection and messaging.
 *
 * Key design principles:
 *   - Classify the URL before attempting injection (no blind scripting.executeScript).
 *   - Never retry injection on permanently restricted pages.
 *   - Maintain a TabRecord per injected tab for diagnostics and lifecycle tracking.
 *   - Return access classification alongside snapshots so callers know WHY data is null.
 */

import { isActivitySnapshot, type ContentCommand } from "../shared/messages";
import { classifyUrl, isInjectable } from "../shared/page-access";
import { SITE_ACCESS } from "../shared/site-access";
import { isQuietSite } from "../shared/routine";
import { isHighPriorityUrl } from "../shared/high-priority-sites";
import type { ActivitySnapshot, AppSnapshot, PageAccessibility } from "../shared/types";
import type { DiagnosticsCollector } from "./diagnostics";

const CONTENT_SCRIPT_ID = "blinkbreak-content";

export interface TabRecord {
  instanceId: string;
  access: PageAccessibility;
  lastHeartbeatAt: number;
  connected: boolean;
}

export interface SnapshotResult {
  snapshot: ActivitySnapshot | null;
  access: PageAccessibility;
}

export class ContentBridge {
  private knownTabs = new Map<number, TabRecord>();
  private hasSiteAccess = false;
  private diagnostics: DiagnosticsCollector | null = null;

  setDiagnostics(d: DiagnosticsCollector): void {
    this.diagnostics = d;
  }

  noteReady(tabId: number, instanceId: string, access: PageAccessibility): void {
    const record: TabRecord = {
      instanceId,
      access,
      lastHeartbeatAt: Date.now(),
      connected: true,
    };
    this.knownTabs.set(tabId, record);
    this.diagnostics?.noteTabRecord(tabId, record);
    this.diagnostics?.record({
      timestamp: Date.now(),
      kind: "content_hello",
      tabId,
      reason: `instance=${instanceId} access=${access}`,
    });
  }

  forgetTab(tabId: number): void {
    if (this.shownTab === tabId) this.releaseSurface();
    this.knownTabs.delete(tabId);
    this.diagnostics?.forgetTab(tabId);
    this.diagnostics?.record({ timestamp: Date.now(), kind: "tab_closed", tabId });
  }

  getTabRecord(tabId: number): TabRecord | undefined {
    return this.knownTabs.get(tabId);
  }

  /**
   * Get the activity snapshot from the active tab, along with its access class.
   * Callers should check `access` to understand WHY `snapshot` may be null.
   */
  get enabled() {
    return this.hasSiteAccess;
  }

  // Only probe call providers, and only when about to interrupt another tab.
  async backgroundCall(activeId?: number) {
    if (!this.enabled) return false;
    const tabs = await chrome.tabs.query({
      url: [
        "meet.google.com",
        "*.zoom.us",
        "*.zoom.com",
        "teams.microsoft.com",
        "teams.live.com",
        "teams.cloud.microsoft",
        "*.webex.com",
        "meet.jit.si",
        "*.whereby.com",
        "*.slack.com",
        "*.discord.com",
      ].map((host) => "https://" + host + "/*"),
    });
    const others = tabs.filter(
      (tab) => tab.id !== activeId && tab.id !== undefined && !tab.discarded,
    );
    if (!others.length) return false;
    if (others.some((tab) => tab.audible)) return true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.all(others.map((tab) => this.send(tab.id!, { type: "CHECK_CALL" }))).then(
          (results) => results.some(Boolean),
        ),
        // Defer this interruption if a meeting tab is unresponsive.
        new Promise<boolean>((resolve) => {
          timeout = setTimeout(() => resolve(true), 800);
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  async getSnapshot(tab?: chrome.tabs.Tab, retry = true): Promise<SnapshotResult> {
    const access = classifyUrl(tab?.url);
    if (!this.hasSiteAccess || tab?.id === undefined || !isInjectable(tab.url)) {
      return { snapshot: null, access };
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        chrome.tabs.sendMessage(tab.id, { type: "GET_ACTIVITY_SNAPSHOT" }),
        new Promise<null>((resolve) => {
          timeoutId = setTimeout(() => resolve(null), 1_200);
        }),
      ]);
      if (isActivitySnapshot(response)) return { snapshot: response, access };
    } catch {
      // Content script not yet ready on this tab.
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    }

    if (retry) {
      await this.ensureOnTab(tab.id, tab.url);
      return this.getSnapshot(tab, false);
    }
    return { snapshot: null, access };
  }

  // Only one foreground tab owns a reminder. Never replay an overlay on all
  // newly loaded tabs, even while the timer is already in a break.
  private shownTab: number | undefined;

  releaseSurface() {
    this.shownTab = undefined;
  }

  async hideSurface(): Promise<void> {
    const id = this.shownTab;
    this.shownTab = undefined;
    if (id !== undefined) await this.send(id, { type: "HIDE_BREAK_UI" });
  }

  async show(state: AppSnapshot, tab?: chrome.tabs.Tab): Promise<boolean> {
    if (this.shownTab !== tab?.id) await this.hideSurface();
    if (
      !this.hasSiteAccess ||
      tab?.id === undefined ||
      !isInjectable(tab.url) ||
      isHighPriorityUrl(tab.url) ||
      isQuietSite(tab.url, state.settings)
    ) {
      await this.hideSurface();
      return false;
    }
    const command: ContentCommand =
      state.timer.status === "break_active"
        ? { type: "SHOW_ACTIVE_BREAK", state }
        : { type: "SHOW_REMINDER", state };
    const accepted = await this.send(tab.id, command);
    if (accepted) this.shownTab = tab.id;
    return accepted;
  }

  private async send(tabId: number, command: ContentCommand): Promise<boolean> {
    try {
      return (await chrome.tabs.sendMessage(tabId, command)) === true;
    } catch {
      return false;
    }
  }

  async setPauseReportingOnTab(tabId: number, enabled: boolean): Promise<void> {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: "SET_PAUSE_REPORTING",
        enabled,
      } satisfies ContentCommand);
    } catch {
      // Tab may be restricted or content script not ready.
    }
  }

  /**
   * Ensures the content script is present on a tab.
   * Classifies the URL first — skips injection entirely for restricted pages.
   */
  async ensureOnTab(tabId: number, url?: string | null): Promise<void> {
    if (!this.hasSiteAccess) return;

    const access = classifyUrl(url);
    if (!isInjectable(url)) {
      this.diagnostics?.record({
        timestamp: Date.now(),
        kind: "injection_skipped",
        tabId,
        reason: `access=${access}`,
      });
      return;
    }

    // Check if already connected.
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: "PING_CONTENT",
      } satisfies ContentCommand);
      if (response?.ready === true) {
        const existing = this.knownTabs.get(tabId);
        if (existing) {
          existing.lastHeartbeatAt = Date.now();
          existing.connected = true;
        }
        return;
      }
    } catch {
      // Not yet connected — proceed to inject.
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
      });
    } catch {
      this.diagnostics?.record({
        timestamp: Date.now(),
        kind: "injection_error",
        tabId,
        reason: `Injection failed (restricted or unavailable)`,
      });
    }
  }

  async syncRegistration(): Promise<void> {
    const hasAccess = await chrome.permissions.contains(SITE_ACCESS).catch(() => false);
    const registered = await chrome.scripting
      ?.getRegisteredContentScripts({ ids: [CONTENT_SCRIPT_ID] })
      .catch(() => []);
    const exists = Boolean(registered?.length);
    const removed = (this.hasSiteAccess || exists) && !hasAccess;
    this.hasSiteAccess = hasAccess;

    if (hasAccess && !exists) {
      await chrome.scripting.registerContentScripts([
        {
          id: CONTENT_SCRIPT_ID,
          matches: ["http://*/*", "https://*/*"],
          js: ["content.js"],
          runAt: "document_start",
          persistAcrossSessions: true,
        },
      ]);
    } else if (!hasAccess && exists) {
      await chrome.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
    }

    if (!hasAccess) {
      await this.hideSurface();
      if (removed) await this.broadcastTracking(false);
      this.knownTabs.clear();
    } else {
      await this.injectIntoActiveTab();
    }
  }

  async broadcastTracking(enabled: boolean): Promise<void> {
    const tabs = await chrome.tabs.query({});
    const batchSize = 12;
    for (let index = 0; index < tabs.length; index += batchSize) {
      await Promise.all(
        tabs.slice(index, index + batchSize).map(async (tab) => {
          if (tab.id === undefined) return;
          try {
            await chrome.tabs.sendMessage(tab.id, {
              type: "SET_ACTIVITY_TRACKING",
              enabled,
            } satisfies ContentCommand);
          } catch {
            // Restricted tab or script not loaded.
          }
        }),
      );
    }
  }

  private async injectIntoActiveTab(): Promise<void> {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id !== undefined) await this.ensureOnTab(tab.id, tab.url);
  }
}
