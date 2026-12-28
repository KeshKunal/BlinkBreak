import { useState } from "react";
import { ArrowRight, Check, Pin, ShieldCheck, Sparkles, Timer } from "lucide-react";
import { Brand, Loading } from "../shared/components/Brand";
import { useApp } from "../shared/use-app";

export function App() {
  const { state, error, access, changeAccess, busy, update, act } = useApp();
  const [minutes, setMinutes] = useState(20);
  const [ready, setReady] = useState(false);
  if (!state) return <Loading error={error} />;
  const begin = async (onPage: boolean) => {
    if (onPage && !access && !(await changeAccess(true))) return;
    if (!onPage && access && !(await changeAccess(false))) return;
    if (
      !(await update({
        breakIntervalMinutes: minutes,
        breakDurationSeconds: 20,
        smartInterruptionEnabled: onPage,
        promptFirst: false,
        onboardingComplete: true,
      }))
    )
      return;
    if (await act({ type: "START_SESSION" })) setReady(true);
  };
  return (
    <main className="welcome">
      <section className="lake">
        <Brand />
        <div>
          <span>{ready ? "Your first break" : "A moment to look away"}</span>
          <strong>{minutes}:00</strong>
        </div>
      </section>
      <section className="setup">
        {ready ? (
          <>
            <div className="symbol">
              <Check />
            </div>
            <h1>You’re all set.</h1>
            <p>
              {access
                ? "Breaks start automatically on supported pages. You can snooze, end early or switch to “Ask first” in Settings."
                : "Watch for the Rest badge on the BlinkBreak icon. Open it to take your break."}
            </p>
            <p className="privacy">
              <Pin />
              Pin BlinkBreak from your browser’s Extensions menu to see the timer, pause reminders
              or start a break anytime.
            </p>
            <button className="primary" onClick={() => window.close()}>
              Back to browsing <ArrowRight />
            </button>
            <button className="link" onClick={() => void chrome.runtime.openOptionsPage()}>
              Customize my routine
            </button>
          </>
        ) : (
          <>
            <h1>
              Give your eyes
              <br />a little time off.
            </h1>
            <p>
              Take 20 seconds to look into the distance. Choose how often you’d like a reminder
              while browsing.
            </p>
            <div className="interval" role="group" aria-label="Break interval">
              {[15, 20, 30, 45].map((n) => (
                <button key={n} aria-pressed={n === minutes} onClick={() => setMinutes(n)}>
                  {n} min
                </button>
              ))}
            </div>
            <h2>
              <Sparkles /> Automatic breaks
            </h2>
            <p className="info">
              With site access, breaks wait for a lull in typing and skip known meetings. On YouTube
              and supported streaming sites, your video pauses and resumes with your break.
            </p>
            <p className="privacy">
              <ShieldCheck />
              Only timing and event counts are used to find pauses. What you type stays private. No
              account or uploads.
            </p>
            <button disabled={busy} className="primary" onClick={() => void begin(true)}>
              Enable on-page reminders
              <ArrowRight />
            </button>
            <button disabled={busy} className="link" onClick={() => void begin(false)}>
              <Timer />
              Use the toolbar badge only
            </button>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
