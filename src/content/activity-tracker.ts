import { PAUSE_CONFIRMATION_MS } from "../shared/heuristics";
import { hasExtensionContext, sendRequest } from "../shared/messages";
import type { ActivitySnapshot } from "../shared/types";
import { hasPlayingMedia, playbackTarget } from "./playback";
import { isHighPriorityUrl } from "../shared/high-priority-sites";

// Some meeting providers also host ordinary chats. Look for active call
// controls or attached live streams without reading messages or media.
export function hasActiveCall() {
  return (
    Array.from(document.querySelectorAll("video,audio")).some(
      (el) =>
        el instanceof HTMLMediaElement &&
        typeof MediaStream !== "undefined" &&
        el.srcObject instanceof MediaStream &&
        el.srcObject.active,
    ) ||
    !!document.querySelector(
      '[aria-label="Leave call" i],[aria-label="Hang up" i],[data-call-ended="false"],[aria-label="Disconnect" i],[aria-label="Leave huddle" i],[data-qa="huddle_leave_button"]',
    )
  );
}

type ActivityKind = "keyboard" | "pointer" | "scroll" | "click";

class TimestampWindow {
  private values: number[] = [];
  private head = 0;

  push(value: number, cutoff: number): void {
    this.values.push(value);
    this.prune(cutoff);
  }

  countSince(cutoff: number): number {
    this.prune(cutoff);
    return this.values.length - this.head;
  }

  private prune(cutoff: number): void {
    while (this.head < this.values.length && this.values[this.head] < cutoff) this.head += 1;
    if (this.head > 64 && this.head * 2 >= this.values.length) {
      this.values = this.values.slice(this.head);
      this.head = 0;
    }
  }

  clear(): void {
    this.values = [];
    this.head = 0;
  }
}

export class ActivityTracker {
  private readonly startedAt = Date.now();
  private lastInteractionAt = this.startedAt;
  private lastKeyboardAt = 0;
  private lastPointerAt = 0;
  private lastScrollAt = 0;
  private lastClickAt = 0;
  private interactionTimes = new TimestampWindow();
  private keyboardTimes = new TimestampWindow();
  private lastPointerEventAt = Number.NEGATIVE_INFINITY;
  private lastScrollEventAt = Number.NEGATIVE_INFINITY;
  private reportingEnabled = false;
  private running = false;
  private idleSignal: number | undefined;

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastInteractionAt = Date.now();
    document.addEventListener("keydown", this.onKeyboard, { capture: true, passive: true });
    document.addEventListener("pointermove", this.onPointer, { capture: true, passive: true });
    document.addEventListener("pointerdown", this.onClick, { capture: true, passive: true });
    document.addEventListener("scroll", this.onScroll, { capture: true, passive: true });
    document.addEventListener("visibilitychange", this.onContextChange, { passive: true });
    document.addEventListener("fullscreenchange", this.onContextChange, { passive: true });
    window.addEventListener("focus", this.onContextChange, { passive: true });
    window.addEventListener("blur", this.onContextChange, { passive: true });
  }

  stop(): void {
    if (this.running) {
      document.removeEventListener("keydown", this.onKeyboard, true);
      document.removeEventListener("pointermove", this.onPointer, true);
      document.removeEventListener("pointerdown", this.onClick, true);
      document.removeEventListener("scroll", this.onScroll, true);
      document.removeEventListener("visibilitychange", this.onContextChange);
      document.removeEventListener("fullscreenchange", this.onContextChange);
      window.removeEventListener("focus", this.onContextChange);
      window.removeEventListener("blur", this.onContextChange);
      this.running = false;
    }
    this.setReportingEnabled(false);
    this.interactionTimes.clear();
    this.keyboardTimes.clear();
    this.lastInteractionAt = Date.now();
    this.lastKeyboardAt = 0;
    this.lastPointerAt = 0;
    this.lastScrollAt = 0;
    this.lastClickAt = 0;
    this.lastPointerEventAt = Number.NEGATIVE_INFINITY;
    this.lastScrollEventAt = Number.NEGATIVE_INFINITY;
  }

  setReportingEnabled(enabled: boolean): void {
    if (enabled === this.reportingEnabled) return;
    this.reportingEnabled = enabled;
    if (enabled) this.queueIdleSignal();
    else this.clearIdleSignal();
  }

  snapshot(now = Date.now()): ActivitySnapshot {
    const cutoff = now - 30_000;
    const isProtected = isHighPriorityUrl(window.location.href) || hasActiveCall();
    const kbdCount = this.keyboardTimes.countSince(cutoff);
    const intCount = this.interactionTimes.countSince(cutoff);
    const workType: ActivitySnapshot["workType"] = isProtected
      ? "meeting"
      : kbdCount >= 8
        ? "coding_flow"
        : intCount > 0
          ? "reading_browsing"
          : "idle";

    return {
      capturedAt: now,
      pageLoadedAt: this.startedAt,
      lastInteractionAt: this.lastInteractionAt,
      lastKeyboardAt: this.lastKeyboardAt,
      lastPointerAt: this.lastPointerAt,
      lastScrollAt: this.lastScrollAt,
      lastClickAt: this.lastClickAt,
      interactionsIn30Seconds: intCount,
      keyboardEventsIn30Seconds: kbdCount,
      pageVisible: document.visibilityState === "visible",
      windowFocused: document.hasFocus(),
      fullscreen: !!document.fullscreenElement,
      mediaPlaying: hasPlayingMedia(),
      canPauseVideo: !isProtected && !!playbackTarget(),
      sensitive: document.activeElement?.matches(
        'input[type=password], input[autocomplete*="cc-"], input[autocomplete="one-time-code"]',
      ),
      isHighPrioritySite: isProtected,
      workType,
    };
  }

  private record(kind: ActivityKind, now = Date.now()): void {
    if (!hasExtensionContext()) {
      this.stop();
      return;
    }
    this.lastInteractionAt = now;
    const cutoff = now - 30_000;
    this.interactionTimes.push(now, cutoff);
    if (kind === "keyboard") {
      this.lastKeyboardAt = now;
      this.keyboardTimes.push(now, cutoff);
    } else if (kind === "pointer") {
      this.lastPointerAt = now;
    } else if (kind === "scroll") {
      this.lastScrollAt = now;
    } else {
      this.lastClickAt = now;
    }
    if (this.reportingEnabled) this.queueIdleSignal();
  }

  private queueIdleSignal(): void {
    // One outstanding timeout per waiting tab. Typing only moves the timestamp.
    if (this.idleSignal !== undefined) return;
    const quietFor = Date.now() - this.lastInteractionAt;
    const delay = PAUSE_CONFIRMATION_MS + 500;
    this.idleSignal = window.setTimeout(
      () => {
        this.idleSignal = undefined;
        if (Date.now() - this.lastInteractionAt < delay) this.queueIdleSignal();
        else this.emit();
      },
      Math.max(0, delay - quietFor),
    );
  }

  private clearIdleSignal(): void {
    if (this.idleSignal !== undefined) window.clearTimeout(this.idleSignal);
    this.idleSignal = undefined;
  }

  private emit(): void {
    if (!this.reportingEnabled || document.visibilityState !== "visible" || !document.hasFocus()) {
      return;
    }
    if (!hasExtensionContext()) {
      this.stop();
      return;
    }
    void sendRequest({ type: "ACTIVITY_UPDATE" }).catch(() => {
      if (!hasExtensionContext()) this.stop();
    });
  }

  private onKeyboard = (): void => this.record("keyboard");

  private onPointer = (event: PointerEvent): void => {
    if (event.timeStamp - this.lastPointerEventAt < 2_000) return;
    this.lastPointerEventAt = event.timeStamp;
    this.record("pointer");
  };

  private onScroll = (event: Event): void => {
    if (event.timeStamp - this.lastScrollEventAt < 500) return;
    this.lastScrollEventAt = event.timeStamp;
    this.record("scroll");
  };
  private onClick = (): void => this.record("click");

  private onContextChange = (): void => {
    if (document.visibilityState === "visible" && document.hasFocus()) {
      if (this.reportingEnabled) this.queueIdleSignal();
    } else {
      this.clearIdleSignal();
    }
  };
}
