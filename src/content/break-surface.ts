import lake from "./lake.webp";
import { sendRequest, type ExtensionRequest } from "../shared/messages";
import { clock } from "../shared/routine";
import { chime } from "../shared/chime";
import type { AppSnapshot } from "../shared/types";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}

export class BreakSurface {
  private host: HTMLDivElement | null = null;
  private started: number | null = null;
  private tick?: number;
  private delayed?: number;
  private previous?: HTMLElement;
  private lifecycle?: AbortController;
  private ending = false;

  get visible() {
    return this.host?.isConnected===true;
  }

  hide() {
    this.lifecycle?.abort();
    window.clearTimeout(this.tick);
    window.clearTimeout(this.delayed);
    this.host?.remove();
    this.host = null;
    this.started = null;
    this.ending = false;
    if (this.previous?.isConnected) this.previous.focus({ preventScroll: true });
    this.previous = undefined;
  }

  // A non-modal reminder never grabs focus or intercepts page key presses.
  showReminder(state: AppSnapshot) {
    if (
      this.visible && this.host &&
      this.started === null &&
      !this.ending &&
      this.host.dataset.snooze === String(state.settings.defaultDeferralMinutes)
    )
      return;
    this.mount(state, false);
  }

  showActive(state: AppSnapshot) {
    if (this.visible && this.started === state.timer.activeBreakStartedAt) return;
    this.mount(state, true);
  }

  private mount({ timer, settings, stats }: AppSnapshot, active: boolean) {
    this.hide();
    const host = (this.host = node("div"));
    host.id = "blinkbreak-break-surface";
    host.dataset.snooze = String(settings.defaultDeferralMinutes);
    this.lifecycle = new AbortController();
    const { signal } = this.lifecycle;
    // A worker can be restarted while a reminder is on screen. Storage
    // remains authoritative even if the worker lost its reference to this tab.
    if (globalThis.chrome?.storage?.onChanged) {
      const sync = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
        const next = changes.timer?.newValue as AppSnapshot["timer"] | undefined;
        if (area !== "local" || !next || this.ending) return;
        if (
          active &&
          next.lastBreakCompletedAt &&
          next.lastBreakCompletedAt >= (this.started ?? Infinity)
        )
          return;
        if (next.status !== (active ? "break_active" : "break_due")) this.hide();
      };
      chrome.storage.onChanged.addListener(sync);
      signal.addEventListener("abort", () => {
        try {
          chrome.storage.onChanged.removeListener(sync);
        } catch {
          /* Extension reloaded. */
        }
      });
    }
    const dark =
      settings.theme === "dark" ||
      (settings.theme === "system" && matchMedia("(prefers-color-scheme:dark)").matches);
    const reduced =
      settings.animationPreference === "reduced" ||
      (settings.animationPreference === "system" &&
        matchMedia("(prefers-reduced-motion:reduce)").matches);
    const root = host.attachShadow({ mode: "closed" });
    const panel = node(
      active ? "dialog" : "section",
      "",
      [active ? "active" : "gentle", dark ? "dark" : "", reduced ? "still" : ""].join(" "),
    );
    panel.setAttribute("aria-labelledby", "break-title");
    const art = node("div", "", "scene");
    art.style.backgroundImage = "url(" + lake + ")";
    const content = node("div", "", "copy");
    const title = node("h1", active ? "Look into the distance." : "Time for an eye break");
    title.id = "break-title";
    const description = node(
      "p",
      active
        ? [
            "Find something far away and let your shoulders drop.",
            "Rest your gaze on the far side of the room. Blink slowly.",
            "Look beyond the screen and take a slow breath.",
          ][stats.completed % 3]
        : "Give your eyes " + settings.breakDurationSeconds + " seconds away from the screen.",
    );
    const actions = node("div", "", "actions");
    const error = node("p", "", "error");
    error.setAttribute("role", "alert");
    let pending = false;
    const act = async (request: ExtensionRequest) => {
      if (pending) return;
      pending = true;
      const result = await sendRequest(request).catch(() => null);
      pending = false;
      if (this.host !== host) return;
      if (!result?.ok) {
        error.textContent = "Couldn’t update the timer. Try again.";
        return;
      }
      if (request.type === "START_BREAK" && result.state?.timer.status === "break_active")
        this.showActive(result.state);
      else this.hide();
    };
    const button = (label: string, request: ExtensionRequest, cls = "") => {
      const btn = node("button", label, cls);
      btn.type = "button";
      btn.onclick = () => void act(request);
      return btn;
    };
    const snooze = { type: "DEFER_BREAK", minutes: settings.defaultDeferralMinutes } as const;
    const skip = button(active ? "End early" : "Skip", { type: "SKIP_BREAK" }, "skip");
    skip.title = "Skip without counting this break";
    if (!active) actions.append(button("Start", { type: "START_BREAK" }, "primary"));
    const delay = node("div", "", "delay");
    const more = node("button", "⌄", "more");
    more.type = "button";
    more.title = "Other snooze lengths";
    more.setAttribute("aria-label", more.title);
    more.setAttribute("aria-expanded", "false");
    const lengths = node("div", "", "lengths");
    lengths.hidden = true;
    for (const minutes of [1, 5, 10, 15]) {
      if (minutes !== snooze.minutes)
        lengths.append(button(minutes + " min", { type: "DEFER_BREAK", minutes }));
    }
    more.onclick = () => {
      lengths.hidden = !lengths.hidden;
      more.setAttribute("aria-expanded", String(!lengths.hidden));
      if (!lengths.hidden) lengths.querySelector("button")?.focus();
    };
    delay.append(button("Snooze " + snooze.minutes + "m", snooze), more);
    actions.append(delay, skip, lengths);
    content.append(node("strong", "BlinkBreak"), title, description);
    panel.append(art, content);
    root.append(node("style", styles), panel);
    document.documentElement.append(host);
    if (!active) {
      content.append(actions, error);
      return;
    }
    const started = (this.started = timer.activeBreakStartedAt ?? Date.now());
    const duration = (timer.activeDuration ?? settings.breakDurationSeconds) * 1000;
    const countdown = node("div", "", "countdown");
    countdown.setAttribute("role", "timer");
    const progress = node("div", "", "progress");
    const fill = node("div");
    progress.append(fill);
    content.append(countdown, progress, actions, error);
    if (document.activeElement instanceof HTMLElement) this.previous = document.activeElement;
    // Native modal focus containment makes the underlying page inert.
    if (panel instanceof HTMLDialogElement) {
      panel.tabIndex = -1;
      panel.addEventListener(
        "cancel",
        (event) => {
          event.preventDefault();
          void act(snooze);
        },
        { signal },
      );
      if (panel.showModal) panel.showModal();
      else panel.open = true;
    }
    this.delayed = window.setTimeout(() => panel.focus({ preventScroll: true }), 30);
    const update = () => {
      window.clearTimeout(this.tick);
      const hidden = document.visibilityState !== "visible";
      host.toggleAttribute("data-page-hidden", hidden);
      if (hidden || this.ending) return;
      const remaining = started + duration - Date.now();
      countdown.textContent = clock(remaining);
      fill.style.width = Math.max(0, (remaining / duration) * 100) + "%";
      if (remaining > 0) {
        this.tick = window.setTimeout(update, Math.min(1000, remaining));
        return;
      }
      this.ending = true;
      window.clearTimeout(this.delayed);
      if (settings.soundEnabled && document.hasFocus()) chime();
      void sendRequest({ type: "COMPLETE_BREAK", elapsedSeconds: duration / 1000 }).catch(
        () => null,
      );
      content.replaceChildren(
        node("h1", "Break complete"),
        node("p", "Come back when you’re ready."),
      );
      this.delayed = window.setTimeout(() => this.hide(), 1500);
    };
    document.addEventListener("visibilitychange", update, { signal });
    update();
  }
}

const styles = `
:host{all:initial;position:fixed;z-index:2147483647;pointer-events:none;inset:auto 20px 20px auto}
*{box-sizing:border-box}
section,dialog{--paper:#fffdfa;--ink:#261f45;--soft:#efeafc;--accent:#5840ad;--muted:#675e77;
pointer-events:auto;padding:0;border:none;overflow:auto;max-height:94dvh;width:min(338px,92vw);border-radius:22px;
background:var(--paper);color:var(--ink);box-shadow:0 12px 60px #1b0d4940,0 0 0 1px #35227318;
font:15px/1.5 "Segoe UI",system-ui,sans-serif;text-align:left;animation:appear .22s ease-out}
.dark{--paper:#241f37;--ink:#fffaff;--muted:#cdc5df;--soft:#393250;--accent:#cfbaff}
dialog{margin:auto;text-align:center;width:min(460px,92vw)}
dialog::backdrop{background:#150e32b8;backdrop-filter:blur(8px)}
.scene{height:min(16vh,90px);background:#ccb9f6 center 73% /cover}
.active .scene{height:min(24vh,178px);background-position:center 78%}
.copy{padding:19px 22px 22px}
.active .copy{padding:24px 28px 26px}
strong{color:var(--accent);font-size:13px}
h1{font-size:21px;letter-spacing:-.035em;margin:4px 0;line-height:1.22}
.active h1{font-size:28px;margin:6px 0}
p{color:var(--muted);margin:6px auto 0;font-size:14px;max-width:320px}
.active p{font-size:16px}
.actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:18px;justify-content:center}
button{cursor:pointer;border:0;font:600 14px "Segoe UI",sans-serif;border-radius:12px;min-height:40px;padding:0 14px;background:var(--soft);color:var(--ink)}
button:hover{filter:brightness(.92)}
button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.primary{background:#5840ad;color:white;flex:1}
.delay,.lengths:not([hidden]){display:flex;align-items:center;justify-content:center}
.delay button:first-child{border-radius:12px 0 0 12px;padding:0 10px}
.more{border-radius:0 12px 12px 0;border-left:1px solid var(--paper);padding:0 10px 6px;font-size:18px}
.lengths{flex-basis:100%;gap:5px}
.lengths button{padding:0 9px;font-size:13px}
.skip{background:transparent;color:var(--muted)}
.skip:hover{background:var(--soft)}
.countdown{font-size:34px;letter-spacing:-.04em;font-weight:600;font-variant-numeric:tabular-nums;margin:14px 0 6px}
.progress{height:5px;background:var(--soft);border-radius:8px;overflow:hidden;margin-bottom:22px}
.progress div{height:100%;background:var(--accent);transition:width 1s linear}
.error:empty{display:none}
.still,.still *{animation:none;transition:none}
@keyframes appear{from{opacity:0;transform:translateY(6px)}}
`;
