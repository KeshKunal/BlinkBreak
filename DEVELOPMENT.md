# BlinkBreak development

## Setup

```bash
npm install
npm run build
```

Load `dist/` as an unpacked extension from `chrome://extensions`.

For active development:

```bash
npm run dev
```

This watches source, public assets, and extension HTML entries and rebuilds the complete `dist/` directory. Press **Reload** on the extension card after a successful build. `npm run dev:ui` is available for CSS/layout work, but Chrome APIs only function in the loaded extension.

## Quality commands

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run verify:dist
npm run check
```

`npm run build` also validates Manifest V3, required entry points, icons, explicit CSP, absence of remote scripts and source maps, 64 KiB runtime bundle limits, and a 512 KiB total package budget.

## Project layout

```text
src/
  background/   controller, state machine, adaptive score
  content/      activity tracker and isolated break surface
  popup/        compact daily control surface
  options/      settings, privacy, and daily summary
  onboarding/   first-run education and contextual consent
  shared/       types, defaults, validation, storage, messaging
  styles/       cross-surface design tokens
public/         manifest and generated extension icons
scripts/        build, watch, icon, and artifact validation
```

## Testing philosophy

Unit tests target the deterministic core:

- initial timer scheduling, due transitions, pause/resume, deferral, completion, and restart recovery;
- high/low activity, fullscreen/media, natural pause, and high-to-low transitions;
- default and malformed settings recovery;
- valid/invalid message payloads;
- settings persistence and malformed local storage;
- activity reporting remains silent during ordinary browsing, waits for a quiet window, and cancels cleanly;
- rolling activity memory, detached media cleanup, hidden animation suspension, and orphaned timer cleanup;
- service-worker restart completion, statistics recovery, and canonical startup storage detection.

Chrome API orchestration is intentionally thin around those pure modules. Always supplement automated checks with the extension acceptance pass below.

## Manual acceptance pass

1. Load the built extension in an isolated profile. Onboarding should offer both toolbar-only and optional on-page reminders. Check both permission outcomes with Chrome's native UI.
2. Pin the extension. Confirm a toolbar-only timer shows Rest when due. Start a break on a restricted page and check the popup.
3. Enable site access and smart timing. Type while a five-minute interval expires. Stop for at least 16 seconds and check the corner reminder leaves keyboard focus alone.
4. Check both Ask first and Automatic, then switch between an ordinary page, a quiet site, a known meeting host, video and fullscreen.
5. Snooze with Escape during an active break. Check the selected delay, restart the worker, and confirm the reminder returns. End early and check that the completion total stays unchanged.
6. Let a break finish. Check the chime when allowed, focus restoration and one completion. Change the length mid-break and verify the original end time holds.
7. Verify a timed pause, an indefinite pause and manual resume. Check work-hour boundaries, including a Friday overnight shift.
8. Try the popup controls, narrow settings layout, keyboard navigation, theme switching, reduced motion and preview.
9. Disable on-page reminders. Verify page observation stops, access is removed, and the badge and popup continue working.
10. Inspect local storage for settings, timer, stats and history. Verify snapshots and visited URLs are absent. Check that there are no external network requests from the extension.

## Release checklist

- `npm ci && npm run check` passes from a clean checkout.
- `dist/manifest.json` has the intended version and optional permissions.
- No development URLs, source maps, or remote code are packaged.
- Popup, onboarding, options, icon sizes, action badge, and content injection are manually checked in current Chrome.
- `README.md`, `ARCHITECTURE.md`, and `PRIVACY.md` reflect any permission or storage changes.
