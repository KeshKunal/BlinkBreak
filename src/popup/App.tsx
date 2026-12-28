import { useEffect, useEffectEvent, useState } from "react";
import {
  BellOff,
  Bell,
  AudioLines,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  Eye,
  Pause,
  Play,
  Settings,
  Volume2,
  VolumeX,
  Sparkles,
  Pin,
  AlarmClock,
  Check,
  Moon,
  Timer,
} from "lucide-react";
import { Brand, Loading } from "../shared/components/Brand";
import { useApp } from "../shared/use-app";
import { clock, duration, onSchedule, isQuietSite } from "../shared/routine";
import { ACTIVITY_WAIT_MS } from "../shared/heuristics";
import { spaceToEnd } from "../shared/space-shortcut";
import { playMusic } from "../shared/music";
import { chime } from "../shared/chime";
import { sendRequest } from "../shared/messages";
import type { AppSnapshot } from "../shared/types";

function options(section: string) {
  void chrome.tabs.create({ url: chrome.runtime.getURL("options.html#" + section) });
}

export function App() {
  const { state, page, access, error, busy, act, update } = useApp();
  const [menu, setMenu] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (e: Event) => {
      if (e.target instanceof Element && !e.target.closest(".pause-area")) setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  if (!state) return <Loading error={error} />;
  const { settings: s, timer: t, stats } = state;
  const paused = t.status === "paused",
    active = t.status === "break_active",
    due = ["break_due", "waiting_for_pause", "evaluating"].includes(t.status);
  const quiet = !onSchedule(s, new Date(now));
  const held = t.presenceState === "absent" || quiet;
  const left = paused
    ? (t.remainingWhenPausedMs ?? 0)
    : active
      ? (t.activeBreakStartedAt ?? now) + (t.activeDuration ?? s.breakDurationSeconds) * 1000 - now
      : t.nextBreakDueAt - (held ? t.exposureLastSampledAt : now);
  const grace =
    t.status === "waiting_for_pause" &&
    t.holdReason === "Waiting for a pause" &&
    t.maxDeferralStartedAt !== null
      ? t.maxDeferralStartedAt + ACTIVITY_WAIT_MS[s.sensitivity] - now
      : null;
  const heading =
    grace !== null && grace > 0
      ? s.promptFirst
        ? "Reminder within"
        : "Break within"
      : active
        ? "Rest your eyes"
        : paused
          ? "Timer paused"
          : quiet
            ? "Outside work hours"
            : due
              ? t.status === "waiting_for_pause" && t.holdReason !== "Toolbar reminder"
                ? "Waiting to start"
                : "Time for a break"
              : t.status === "deferred"
                ? "Snoozed for"
                : held
                  ? "Timer on hold"
                  : "Next break in";
  const host = page?.host ?? "";
  const muted = isQuietSite(host, s);
  const toggleSite = () =>
    void update({
      quietSites: muted ? s.quietSites.filter((site) => site !== host) : [...s.quietSites, host],
    });
  const status =
    t.resumeAt && paused
      ? "Resumes at " +
        new Date(t.resumeAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : paused
        ? "Paused until you resume"
        : t.holdReason === "Toolbar reminder"
          ? access
            ? "Toolbar only on this page"
            : "Enable on-page reminders"
          : t.holdReason ||
            page?.reason ||
            (!access
              ? "Toolbar only · Enable page reminders"
              : s.smartInterruptionEnabled
                ? "Smart timing on"
                : "Fixed timing");
  const StatusIcon =
    paused || quiet ? Moon : !access ? Pin : s.smartInterruptionEnabled ? Sparkles : Timer;
  const openSound = () => {
    if (!s.soundEnabled) chime();
    void update({ soundEnabled: !s.soundEnabled });
  };
  return (
    <main className="popup">
      <header>
        <Brand />
        <div>
          {host &&
            (!muted || s.quietSites.includes(host)) &&
            (muted || s.quietSites.length < 100) && (
              <button
                className="icon"
                title={(muted ? "Remove from quiet sites · " : "Mute reminders on ") + host}
                aria-label={"Quiet site " + host}
                aria-pressed={muted}
                disabled={busy}
                onClick={toggleSite}
              >
                {muted ? <BellOff /> : <Bell />}
              </button>
            )}
          <button
            className="icon"
            disabled={busy}
            onClick={openSound}
            title={s.soundEnabled ? "Mute end chime" : "Enable end chime"}
            aria-label="End chime"
            aria-pressed={s.soundEnabled}
          >
            {s.soundEnabled ? <Volume2 /> : <VolumeX />}
          </button>
          <button
            className="icon"
            title="Settings"
            aria-label="Open settings"
            onClick={() => void chrome.runtime.openOptionsPage()}
          >
            <Settings />
          </button>
        </div>
      </header>
      <section className="lake vista" aria-label={heading}>
        <h1>{heading}</h1>
        <strong role="timer" className={due && !grace ? "ready" : ""}>
          {grace !== null && grace > 0
            ? clock(grace)
            : due
              ? t.status === "waiting_for_pause" && t.holdReason !== "Toolbar reminder"
                ? "On hold"
                : "Ready"
              : clock(left)}
        </strong>
      </section>
      {active ? (
        <Active
          state={state}
          act={act}
          toolbarOnly={!access || page?.reason === "Toolbar only on this page"}
        />
      ) : (
        <>
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void act(paused ? { type: "RESUME_TIMER" } : { type: "TAKE_BREAK_NOW" })
              }
            >
              {paused ? (
                <>
                  <Play />
                  Resume timer
                </>
              ) : (
                <>
                  <Eye />
                  Take a break <span>{duration(s.breakDurationSeconds)}</span>
                </>
              )}
            </button>
            {!paused && (
              <div className="pause-area">
                <button
                  className="secondary"
                  disabled={busy}
                  aria-expanded={menu}
                  onClick={() => setMenu(!menu)}
                >
                  <Pause /> Pause <ChevronDown />
                </button>
                {menu && (
                  <div className="pause-menu" role="group" aria-label="Pause for">
                    {[15, 30, 60, 120, undefined].map((m) => (
                      <button
                        key={m ?? 0}
                        onClick={() => {
                          setMenu(false);
                          void act({ type: "PAUSE_TIMER", minutes: m });
                        }}
                      >
                        {m
                          ? m < 60
                            ? m + " minutes"
                            : m / 60 + (m === 60 ? " hour" : " hours")
                          : "Until I resume"}
                      </button>
                    ))}
                    <button
                      onClick={() => {
                        setMenu(false);
                        void act({ type: "START_SESSION" });
                      }}
                    >
                      Restart timer
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          {due && (
            <div className="due-actions">
              <button
                className="link"
                onClick={() => void act({ type: "DEFER_BREAK", minutes: s.defaultDeferralMinutes })}
              >
                Snooze {s.defaultDeferralMinutes}m
              </button>
              <button className="link" onClick={() => void act({ type: "SKIP_BREAK" })}>
                Skip this break
              </button>
            </div>
          )}
          <button className="today" onClick={() => options("activity")}>
            <span className="today-head">
              <b>Today</b>
              <span>
                <ChartNoAxesColumn />
                Activity
                <ChevronRight />
              </span>
            </span>
            <span className="segments">
              {Array.from({ length: s.dailyGoal }, (_, i) => (
                <i key={i} className={i < stats.completed ? "filled" : ""} />
              ))}
            </span>
            <span className="metrics">
              <span>
                {stats.completed >= s.dailyGoal && <Check />}
                <b>{stats.completed}</b> / {s.dailyGoal} breaks
              </span>
              <span>
                <b>{duration(stats.totalBreakSeconds)}</b> rested
              </span>
            </span>
          </button>
          <button
            className="status"
            onClick={() => options(paused || quiet ? "schedule" : "reminders")}
          >
            <StatusIcon /> {status}
            <ChevronRight />
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </main>
  );
}

function Active({
  state: { timer, settings },
  toolbarOnly,
  act,
}: {
  state: AppSnapshot;
  toolbarOnly: boolean;
  act: ReturnType<typeof useApp>["act"];
}) {
  const seconds = timer.activeDuration ?? settings.breakDurationSeconds;
  const [music, setMusic] = useState(settings.musicEnabled);
  const endEarly = useEffectEvent(() => void act({ type: "SKIP_BREAK" }));
  useEffect(() => spaceToEnd(() => endEarly()), []);
  useEffect(() => {
    if (!toolbarOnly || !music || timer.activeBreakStartedAt === null) return;
    return playMusic(timer.activeBreakStartedAt + seconds * 1000, () => setMusic(false));
  }, [toolbarOnly, music, timer.activeBreakStartedAt, seconds]);
  useEffect(() => {
    if (timer.activeBreakStartedAt === null) return;
    const id = window.setTimeout(
      () => {
        if (settings.soundEnabled && document.hasFocus()) chime();
        void sendRequest({ type: "COMPLETE_BREAK", elapsedSeconds: seconds }).catch(() => null);
      },
      Math.max(0, timer.activeBreakStartedAt + seconds * 1000 - Date.now()),
    );
    return () => clearTimeout(id);
  }, [timer.activeBreakStartedAt, seconds, settings.soundEnabled]);
  return (
    <section className="rest">
      <h2>Look into the distance.</h2>
      <p>Find something far away. Relax your shoulders and blink slowly.</p>
      {toolbarOnly && (
        <button className="link" aria-pressed={music} onClick={() => setMusic(!music)}>
          <AudioLines /> {music ? "Mute music" : "Play music"}
        </button>
      )}
      {settings.soundEnabled && (
        <small>
          <AudioLines /> End chime on
        </small>
      )}
      <div className="actions">
        <button
          className="secondary"
          onClick={() =>
            void act({ type: "DEFER_BREAK", minutes: settings.defaultDeferralMinutes })
          }
        >
          <AlarmClock />
          Snooze {settings.defaultDeferralMinutes}m
        </button>
        <button
          className="link"
          title="End early (Space)"
          aria-keyshortcuts="Space"
          onClick={() => void act({ type: "SKIP_BREAK" })}
        >
          End early
        </button>
      </div>
    </section>
  );
}
