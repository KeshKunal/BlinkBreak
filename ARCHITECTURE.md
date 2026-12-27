# BlinkBreak architecture

BlinkBreak is a Manifest V3 extension for Chrome 120 and later. Vite builds three React pages. esbuild bundles the background service worker and an optional content script. The shipped extension has no server dependencies.

## Lifecycle

```mermaid
flowchart TD
  A[Toolbar, settings, alarms and tab events] --> B[Serialized controller]
  B <--> C[(Chrome local storage)]
  B --> D[Work hours and foreground tab]
  D --> E[Exposure and presence]
  E --> F{Interval reached?}
  F -->|No| G[Schedule next sample]
  F -->|Yes| H[Context and pause assessment]
  H -->|Cannot deliver| I[Rest badge and retry]
  H -->|Ask first| J[Corner reminder]
  J -->|Start| K[Timed break]
  H -->|Automatic and acknowledged| K
  I -->|Manual start| K
  J -->|Snooze| G
  K -->|Finish, skip or snooze| G
```

## Worker and timing

- `background/controller.ts` serializes events through a promise queue. It loads validated local state for each operation. Alarm, page and popup requests can race. The worker checks the active state and start timestamp before it awards a completion.
- One named alarm targets the next sample or earlier deadline during counting and deferral. Samples normally occur a minute apart, within the five-minute credit cap. Pausing stores the remaining time and optional wake timestamp. Working hours use local time. An overnight shift belongs to its start day.
- `background/timer-engine.ts` handles transitions, restart recovery and statistics. Snooze sets a separate exposure goal. An active break freezes its duration. Completion resets the goal to the configured interval. Skip and end early reset without credit. A missed sample window of ten minutes starts a fresh session.
- `background/exposure-tracker.ts` applies the elapsed credit. The controller uses browser focus for toolbar or fixed timing. With smart timing and a snapshot, `shared/presence-detector.ts` also considers interaction recency and passive reading. Time outside the foreground browser is held at sample checks.
- `shared/context-detector.ts` and `background/interruption-engine.ts` protect known meeting sites, fullscreen and video, then assess input timing. Smart timing waits for a 15-second lull and scores recent activity. Its ten-minute wait cap never bypasses protected contexts or quiet sites. The toolbar remains available.
- Content and popup clocks use timestamps. Chrome alarms provide recovery when a surface disappears. Timer completion measures elapsed time and does not verify attention.

## Page access and messaging

The only required permissions are alarms and storage. The content bridge registers a packaged script at document start with optional HTTP/HTTPS origins and scripting access. It checks existing tabs before injection. A content instance disposes its predecessor and sends a hello with retry. The worker sends tracking and reporting flags. The page keeps rolling event counts, without keyboard values. Quiet reporting is enabled while waiting for a pause.

The controller rechecks the foreground tab before automatic delivery. The receiving page also checks current restrictions and acknowledges display. A closed shadow root isolates the corner reminder and native modal dialog. A visibility change, fullscreen or video can remove a surface. A storage listener cleans stale surfaces across worker restarts. The timer can follow the user back to an eligible tab.

Messages use the discriminated unions and runtime validation in `shared/messages.ts`. Diagnostics are bounded in memory and omit URLs. There is no externally connectable API.

## Persistence and UI

The shared storage layer sanitizes settings and timestamps, defaults missing fields from older builds and rolls daily statistics into a six-day archive. The current day plus the archive power the activity view. The shared React hook handles refresh, permission changes, preference application and retry. The settings preview does not create a timer or write statistics.

`npm run icons` regenerates the extension icons from the SVG and draws the original seeded landscape at two sizes. The content script embeds the smaller image. The React pages share the larger asset and local DM Sans. See [development](DEVELOPMENT.md) for testing and package checks.
