# BlinkBreak 2.0

A local Chrome extension for taking short breaks from the screen. Built by KSquare.

[See the popup](store-assets/v2/popup.png) · [First run](store-assets/v2/onboarding.png) · [Settings](store-assets/v2/settings.png) · [Break](store-assets/v2/break.png)

## Get started

1. Extract `BlinkBreak-v2.0.0.zip`, or run `npm ci` and `npm run build` to generate `dist/`.
2. Open `chrome://extensions`, turn on Developer mode and choose **Load unpacked**. Select the extracted folder or `dist/`, whichever contains the built manifest and background.js. For an existing unpacked install pointed at this build, use **Reload**.
3. Choose a routine. Setup suggests 20 seconds every 20 minutes. Pin BlinkBreak from the Extensions menu for easy access.

## Choose how reminders work

- **Toolbar only** requires no site access. The icon shows **Rest** when a break is due. Open it to start. Keep the popup open for the end chime on pages without an overlay.
- **On-page reminders** use optional permission on regular web pages. The default corner prompt waits for you to start. Choose **Automatic** under Reminders to go straight to the break. Protected pages and detected videos or fullscreen sessions hold on-page reminders. The toolbar still works.
- **Smart timing** waits for a lull in activity. Switch it off for fixed intervals with the same page protections. This is a browser timer. It cannot measure gaze or activity in other apps.

## During the day

- Start early with **Take a break**. Look away from the screen. Turn on the chime for a cue to return. Browser audio rules can silence it.
- Use **Snooze** for your usual delay, its arrow for another length, or Escape during a full break. **End early** and **Skip** start a new interval without adding to your completed count.
- Use **Pause** to hold the remaining time for 15, 30, 60 or 120 minutes or until you resume. **Restart timer** gives you a fresh interval after time away.
- Use the bell to quiet the current website. Manage domains and their subdomains in **Reminders**. Set local working hours and see your last seven days in settings.
- Existing intervals and daily totals carry forward. New weekly history starts with the data already available. The default reminder style is now **Ask first**.

[Privacy](PRIVACY.md) · [Design decisions](REDESIGN.md) · [Architecture](ARCHITECTURE.md) · [Development](DEVELOPMENT.md)

Run `npm run check` for type checking, lint, tests and build validation. Run `npm run package` to create the ZIP. Runtime code, art and fonts ship locally. Code is MIT licensed. DM Sans is distributed under the [OFL](public/DM-Sans-LICENSE.txt).
