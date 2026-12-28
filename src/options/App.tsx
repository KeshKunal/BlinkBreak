import { BreakSurface } from "../content/break-surface";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  CalendarClock,
  Laptop,
  Bell,
  Palette,
  ChartNoAxesColumn,
  LockKeyhole,
  Play,
  Video,
  Check,
  X,
  Sun,
  Moon,
  Monitor,
  Eye,
  Timer,
  Minus,
  Plus,
  AlarmClock,
  AudioLines,
  Sparkles,
  SlidersHorizontal,
  Clock3,
  Coffee,
  type LucideIcon,
} from "lucide-react";
import { Brand, Loading } from "../shared/components/Brand";
import { Toggle } from "../shared/components/Toggle";
import { useApp } from "../shared/use-app";
import { localDateKey } from "../shared/defaults";
import { duration, normalizeDomain } from "../shared/routine";
import { chime } from "../shared/chime";

import type { AppSnapshot, UserSettings } from "../shared/types";

const pages = [
  ["schedule", "Break schedule", CalendarClock, "Choose when to pause and how long to rest."],
  ["reminders", "Reminders", Bell, "Decide how BlinkBreak gets your attention."],
  ["appearance", "Look & sound", Palette, "Make breaks comfortable in your workspace."],
  ["activity", "Your activity", ChartNoAxesColumn, "A week of small moments away from the screen."],
] as const;

const presets = [
  ["Frequent", 15, 20, Clock3],
  ["20-20-20", 20, 20, Eye],
  ["Long focus", 30, 60, Coffee],
] as const;

export function App() {
  const { state, error, saved, access, update, changeAccess, busy } = useApp();
  const [hash, setHash] = useState(location.hash.slice(1));
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    const change = () => {
      setHash(location.hash.slice(1));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (!state) return <Loading error={error} />;
  const [section, title, , subtitle] = pages.find((p) => p[0] === hash) ?? pages[0];
  const { settings: s } = state;
  const toggle = (key: keyof UserSettings, label: string, disabled = false) => (
    <Toggle
      label={label}
      checked={!!s[key]}
      disabled={disabled}
      onChange={(checked) => void update({ [key]: checked })}
    />
  );
  return (
    <div className="settings">
      <aside>
        <Brand />
        <nav aria-label="Settings">
          {pages.map(([id, name, Icon]) => (
            <a href={"#" + id} key={id} aria-current={id === section ? "page" : undefined}>
              <Icon />
              {name}
            </a>
          ))}
        </nav>
        <footer>
          <LockKeyhole /> Stored on this device
          <small>BlinkBreak v{chrome.runtime.getManifest().version}</small>
        </footer>
      </aside>
      <main>
        <header>
          <div>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <small role="status">
            <Check />
            {busy ? "Saving…" : saved ? "Saved" : "Auto-save on"}
          </small>
        </header>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {section === "schedule" && (
          <>
            <section className="lake banner">
              <strong>
                {s.breakDurationSeconds} sec <span>every</span> {s.breakIntervalMinutes} min
              </strong>
              <button className="secondary" onClick={() => setPreview(true)}>
                <Play />
                Preview break
              </button>
            </section>
            <h2>Routine</h2>
            <div className="presets">
              {presets.map(([name, interval, seconds, Icon]) => (
                <button
                  key={name}
                  aria-pressed={
                    s.breakIntervalMinutes === interval && s.breakDurationSeconds === seconds
                  }
                  onClick={() =>
                    void update({ breakIntervalMinutes: interval, breakDurationSeconds: seconds })
                  }
                >
                  <Icon />
                  <span>
                    {name}
                    <small>
                      {interval} min · {seconds} sec
                    </small>
                  </span>
                  <Check />
                </button>
              ))}
            </div>
            <section className="card">
              <Row
                icon={Timer}
                title="Break every"
                detail="Changing the interval starts a fresh timer."
              >
                <Stepper
                  label="Interval in minutes"
                  value={s.breakIntervalMinutes}
                  min={5}
                  max={120}
                  suffix="min"
                  onSave={(value) => void update({ breakIntervalMinutes: value })}
                />
              </Row>
              <Row icon={Eye} title="Rest for">
                <Stepper
                  label="Break length in seconds"
                  value={s.breakDurationSeconds}
                  min={10}
                  max={120}
                  suffix="sec"
                  onSave={(value) => void update({ breakDurationSeconds: value })}
                />
              </Row>
            </section>
            <section className="card">
              <DeviceTime />
            </section>
            <h2>Working hours</h2>
            <section className="card">
              <Row
                icon={CalendarClock}
                title="Limit reminders to working hours"
                detail="Start fresh each workday, in your local time."
              >
                {toggle("workHours", "Limit reminders to working hours")}
              </Row>
              {s.workHours && (
                <>
                  <Row
                    title="From / to"
                    detail={
                      s.workStart === s.workEnd
                        ? "All day"
                        : s.workStart > s.workEnd
                          ? "Ends the following day."
                          : undefined
                    }
                  >
                    <div className="hours">
                      {(["workStart", "workEnd"] as const).map((k) => (
                        <input
                          type="time"
                          key={s[k] + k}
                          aria-label={k === "workStart" ? "Start time" : "End time"}
                          defaultValue={s[k]}
                          onBlur={(e) => {
                            if (e.target.value) void update({ [k]: e.target.value });
                            else e.target.value = s[k];
                          }}
                        />
                      ))}
                    </div>
                  </Row>
                  <Row title="Monday to Friday only">
                    {toggle("weekdaysOnly", "Monday to Friday only")}
                  </Row>
                </>
              )}
            </section>
          </>
        )}
        {section === "reminders" && (
          <>
            <section className="card permission">
              <Row
                icon={Bell}
                title="On-page reminders"
                detail={
                  access
                    ? "Enabled on regular websites. Turn off to remove site access."
                    : "Allow site access for reminders on regular web pages. Otherwise pin BlinkBreak and watch for the Rest badge."
                }
              >
                <Toggle
                  label="On-page reminders"
                  checked={access}
                  disabled={busy}
                  onChange={(value) => void changeAccess(value)}
                />
              </Row>
            </section>
            <h2>Delivery</h2>
            <section className="card">
              <Row
                icon={SlidersHorizontal}
                title="Reminder style"
                detail={
                  s.promptFirst
                    ? "A small corner prompt waits for you to start."
                    : "The break covers the page as soon as it’s ready."
                }
              >
                <Choices
                  disabled={!access}
                  label="Reminder style"
                  options={["Ask first", "Automatic"]}
                  index={s.promptFirst ? 0 : 1}
                  select={(i) => void update({ promptFirst: i === 0 })}
                />
              </Row>
              <Row
                icon={Video}
                title="Pause videos for breaks"
                detail="Pause and resume on YouTube, Netflix, Prime Video, JioHotstar and other supported players, even in full screen. Turn off to wait until playback stops."
              >
                {toggle("pauseVideo", "Pause videos for breaks", !access)}
              </Row>
              <Row icon={AlarmClock} title="Snooze for" detail="Escape also snoozes an open break.">
                <Stepper
                  value={s.defaultDeferralMinutes}
                  label="Snooze in minutes"
                  min={1}
                  max={30}
                  suffix="min"
                  onSave={(n) => void update({ defaultDeferralMinutes: n })}
                />
              </Row>
              <Row
                icon={Sparkles}
                title="Smart timing"
                detail="Wait for a lull in typing or scrolling. Uses local event timing and counts, never what you type."
              >
                {toggle("smartInterruptionEnabled", "Smart timing", !access)}
              </Row>
              {access && s.smartInterruptionEnabled && (
                <Row
                  title="Maximum wait"
                  detail="After this much typing or scrolling, the break appears anyway. Calls and protected tasks stay quiet."
                >
                  <Choices
                    label="Maximum wait"
                    options={["30 sec", "60 sec", "90 sec"]}
                    index={["low", "balanced", "high"].indexOf(s.sensitivity)}
                    select={(i) =>
                      void update({ sensitivity: (["low", "balanced", "high"] as const)[i] })
                    }
                  />
                </Row>
              )}
            </section>
            <h2>Quiet sites</h2>
            <section className="card sites">
              <p>
                Breaks wait during known calls, presentations, live streams, checkout and exams. Add
                a site to keep it and its subdomains quiet, even during video playback.
              </p>
              <QuietSites sites={s.quietSites} save={(quietSites) => update({ quietSites })} />
            </section>
          </>
        )}
        {section === "appearance" && (
          <>
            <section className="lake banner">
              <strong>Look far away.</strong>
              <button className="secondary" onClick={() => setPreview(true)}>
                <Play />
                Preview break
              </button>
            </section>
            <h2>Theme</h2>
            <div className="presets">
              {(
                [
                  ["system", "System", Monitor],
                  ["light", "Light", Sun],
                  ["dark", "Dark", Moon],
                ] as const
              ).map(([id, name, Icon]) => (
                <button
                  key={id}
                  aria-pressed={s.theme === id}
                  onClick={() => void update({ theme: id })}
                >
                  <Icon />
                  {name}
                  <Check />
                </button>
              ))}
            </div>
            <section className="card">
              <Row title="Motion" detail="Applies to transitions and the break screen.">
                <Choices
                  label="Motion"
                  index={["system", "full", "reduced"].indexOf(s.animationPreference)}
                  options={["System", "Full", "Reduced"]}
                  select={(i) =>
                    void update({
                      animationPreference: (["system", "full", "reduced"] as const)[i],
                    })
                  }
                />
              </Row>
              <Row
                icon={AudioLines}
                title="Break music"
                detail="A soft instrumental loop during breaks. Preview it above or start it from the break screen."
              >
                {toggle("musicEnabled", "Break music")}
              </Row>
              <Row
                icon={AudioLines}
                title="End chime"
                detail="A soft cue when you can look back. Some sites block audio."
              >
                <div className="hours">
                  <button className="link" onClick={chime}>
                    Test sound
                  </button>
                  {toggle("soundEnabled", "End chime")}
                </div>
              </Row>
            </section>
          </>
        )}
        {section === "activity" && <Activity state={state} update={update} />}
      </main>
      {preview && <Preview state={state} close={() => setPreview(false)} />}
    </div>
  );
}

// The Chrome permission itself is the preference, including after external
// revocation. This control is only mounted on the schedule page.
function DeviceTime() {
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const refresh = () =>
      void chrome.permissions.contains({ permissions: ["idle"] }).then(setEnabled);
    refresh();
    chrome.permissions.onAdded.addListener(refresh);
    chrome.permissions.onRemoved.addListener(refresh);
    return () => {
      chrome.permissions.onAdded.removeListener(refresh);
      chrome.permissions.onRemoved.removeListener(refresh);
    };
  }, []);
  const change = async (next: boolean) => {
    setPending(true);
    setError("");
    try {
      const changed = next
        ? await chrome.permissions.request({ permissions: ["idle"] })
        : await chrome.permissions.remove({ permissions: ["idle"] });
      if (changed) setEnabled(next);
      else setError("Permission unchanged.");
    } catch {
      setError("Check Chrome’s extension permissions.");
    } finally {
      setPending(false);
    }
  };
  return (
    <Row
      icon={Laptop}
      title="Count time in other apps"
      detail={
        error ||
        "While Chrome is open, count active computer use. Breaks wait for your return. BlinkBreak can’t see which app you use."
      }
    >
      <Toggle
        label="Count time in other apps"
        checked={enabled}
        disabled={pending}
        onChange={(value) => void change(value)}
      />
    </Row>
  );
}

function Preview({ state, close }: { state: AppSnapshot; close: () => void }) {
  const initial = useRef({ state, close });
  useEffect(() => {
    const { state, close } = initial.current;
    const surface = new BreakSurface(close);
    surface.showActive({
      ...state,
      timer: {
        ...state.timer,
        activeBreakStartedAt: Date.now(),
        activeDuration: state.settings.breakDurationSeconds,
      },
    });
    return () => surface.hide();
  }, []);
  return null;
}

function Row({
  title,
  icon: Icon,
  detail,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <div className="row">
      <div>
        {Icon && <Icon />}
        <div>
          <strong>{title}</strong>
          {detail && <p>{detail}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

function Stepper({
  value,
  min,
  max,
  label,
  suffix,
  onSave,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  suffix: string;
  onSave: (n: number) => void;
}) {
  return (
    <div className="stepper">
      <button
        disabled={value <= min}
        aria-label={"Decrease " + label}
        onClick={() => onSave(value - 1)}
      >
        <Minus />
      </button>
      <label>
        <input
          key={value}
          type="number"
          aria-label={label}
          min={min}
          max={max}
          defaultValue={value}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const n = Math.round(
              Math.min(max, Math.max(min, e.currentTarget.valueAsNumber || value)),
            );
            e.currentTarget.value = String(n);
            if (n !== value) onSave(n);
          }}
        />
        {suffix}
      </label>
      <button
        disabled={value >= max}
        aria-label={"Increase " + label}
        onClick={() => onSave(value + 1)}
      >
        <Plus />
      </button>
    </div>
  );
}

function Choices({
  label,
  index,
  options,
  select,
  disabled,
}: {
  label: string;
  index: number;
  options: string[];
  select: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((name, i) => (
        <button key={name} disabled={disabled} aria-pressed={index === i} onClick={() => select(i)}>
          {name}
        </button>
      ))}
    </div>
  );
}

function QuietSites({
  sites,
  save,
}: {
  sites: string[];
  save: (sites: string[]) => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            host = normalizeDomain(new FormData(form).get("domain"));
          if (!host || (!host.includes(".") && host !== "localhost"))
            return setError("Enter a website such as example.com.");
          if (sites.includes(host)) return setError("This site is already in the list.");
          if (sites.length >= 100) return setError("Remove a site before adding another.");
          setError("");
          if (await save([...sites, host])) form.reset();
        }}
      >
        <input name="domain" required placeholder="example.com" aria-label="Quiet website" />
        <button className="primary">
          <Plus />
          Add site
        </button>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {sites.map((site) => (
        <div className="domain" key={site}>
          {site}
          <button
            className="icon"
            aria-label={"Remove " + site}
            onClick={() => void save(sites.filter((x) => x !== site))}
          >
            <X />
          </button>
        </div>
      ))}
    </>
  );
}

function Activity({
  state,
  update,
}: {
  state: AppSnapshot;
  update: (patch: Partial<UserSettings>) => Promise<boolean>;
}) {
  const { history = [], stats, settings } = state;
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + i);
    return {
      label: i === 6 ? "Today" : date.toLocaleDateString(undefined, { weekday: "short" }),
      stats: [...history, stats].find((day) => day.date === localDateKey(date)),
    };
  });
  const max = Math.max(settings.dailyGoal, ...week.map((d) => d.stats?.completed ?? 0));
  return (
    <>
      <section className="card activity">
        <div className="numbers">
          <div>
            <small>Breaks today</small>
            <strong>
              {stats.completed} / {settings.dailyGoal}
            </strong>
          </div>
          <div>
            <small>Time rested</small>
            <strong>{duration(stats.totalBreakSeconds)}</strong>
          </div>
          <div>
            <small>Snoozes today</small>
            <strong>{stats.deferred}</strong>
          </div>
        </div>
        <h2>Completed breaks</h2>
        <div className="bars">
          {week.map(({ label, stats: day }, i) => (
            <div key={i}>
              <b>{day?.completed ?? "–"}</b>
              <span style={{ height: Math.max(3, (140 * (day?.completed ?? 0)) / max) }} />
              <small>{label}</small>
            </div>
          ))}
        </div>
        <p>Only finished timers count. A dash means no record for that day.</p>
      </section>
      <h2>Daily target</h2>
      <section className="card">
        <Row title="Breaks per day" detail="A personal reference. This won’t change your schedule.">
          <Stepper
            label="Daily goal"
            value={settings.dailyGoal}
            suffix=""
            min={1}
            max={24}
            onSave={(dailyGoal) => void update({ dailyGoal })}
          />
        </Row>
      </section>
    </>
  );
}
