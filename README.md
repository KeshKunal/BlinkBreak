<div align="center">
  <img src="public/icons/icon-128.png" width="76" height="76" alt="">
  <h1>BlinkBreak</h1>
  <p><strong>A Chrome extension that makes time to look away from the screen.</strong></p>
  <p>
    <a href="https://github.com/KeshKunal/BlinkBreak/releases/download/v2.1.0/BlinkBreak-v2.1.0.zip"><strong>Download BlinkBreak 2.1.0</strong></a>
    &nbsp; · &nbsp; <a href="#install-in-chrome">Install</a>
    &nbsp; · &nbsp; <a href="#when-a-break-is-due">How it works</a>
    &nbsp; · &nbsp; <a href="PRIVACY.md">Privacy</a>
  </p>
  <img src="store-assets/v2.1/break.png" width="880" alt="A timed break over a writing session, with a sunset over the lake, a countdown and easy ways to snooze or end early">
</div>

You sit down to answer one email. A few tabs, a call and a long document later, an hour has passed. BlinkBreak gives you a short, regular cue to lift your eyes and look at something farther away.

Setup suggests **20 seconds every 20 minutes**. When you're typing, BlinkBreak looks for a pause. If you keep working, the break still appears after a short wait. If you're presenting or on a detected call, it waits until the interruption is safer.

## Install in Chrome

1. Download the [extension ZIP](https://github.com/KeshKunal/BlinkBreak/releases/download/v2.1.0/BlinkBreak-v2.1.0.zip) and extract it to a folder you plan to keep. The [latest release](https://github.com/KeshKunal/BlinkBreak/releases/latest) also lists the packaged ZIP under Assets.
2. Open `chrome://extensions` in Chrome 120 or later. Turn on **Developer mode** and click **Load unpacked**.
3. Select the extracted folder containing `manifest.json`. Choose an interval and enable **On-page reminders** for automatic breaks.
4. Pin BlinkBreak from Chrome's Extensions menu to see the timer, start a break early or pause reminders.

**Updating an unpacked install?** Replace the files in the same extension folder, then click **Reload** on BlinkBreak in `chrome://extensions`. Refresh open tabs. Your saved preferences carry over. To switch from a corner prompt to automatic breaks, open **Settings → Reminders → Automatic**.

## Switching between Chrome and other apps

Working in an editor, spreadsheet or design tool? Turn on **Settings → Break schedule → Count time in other apps**. This is optional and off by default. It works independently of site access. [See the setting](store-assets/v2.1/schedule.png).

While Chrome is running, BlinkBreak uses [Chrome’s idle API](https://developer.chrome.com/docs/extensions/reference/api/idle) to sample whether the computer is active, idle or locked. Active time in another app counts toward the same interval. If a break becomes due, BlinkBreak keeps it pending and checks your tab when you return. It never opens a window over another app.

The estimate relies on recent computer input. Reading or watching a movie outside Chrome without using the keyboard or mouse can look like idle time after a minute. BlinkBreak cannot identify the other app, see its contents, or count time while Chrome is closed.

## When a break is due

| What you're doing | How BlinkBreak responds |
| --- | --- |
| Reading or browsing quietly | Starts the break when the interval is up. |
| Typing, scrolling or chatting | Looks for a pause of about 15 seconds. Ordinary activity can delay a break by **60 seconds** by default. Choose 30, 60 or 90 seconds in **Reminders → Maximum wait**. |
| Watching an on-demand video | Pauses a supported player, including in fullscreen. Resumes it when the break closes if you're still focused on the same video at the same position. |
| On a detected call, presenting, taking an exam or checking out | Holds the break. The typing deadline never overrides a protected task. |
| On a quiet site, outside work hours or away from Chrome | Respects your quiet list and schedule. Idle time away can pause or reset the interval. |
| On a Chrome page that blocks extensions | Shows **Rest** on the toolbar. Open the popup to start manually. |

**For example**, if your break is due at 2:00 and you keep writing, BlinkBreak aims to interrupt by 2:01. If you join a meeting at 2:00:45, the deadline stops. When you return to ordinary work, the break is still due and you have a fresh chance to finish your sentence. Chrome may deliver alarms late, especially after sleep.

<p align="center">
  <img src="store-assets/v2.1/popup.png" width="29%" alt="Toolbar popup showing the next break, manual break and pause buttons, and daily progress">
  &nbsp;
  <img src="store-assets/v2.1/reminders.png" width="65%" alt="Reminders settings with automatic delivery, video pause, a maximum wait of 60 seconds and a quiet sites list">
</p>

### During a break

| Control | What happens |
| --- | --- |
| <kbd>Space</kbd> | Ends the break early and starts the next interval. A brief typing safeguard helps prevent an accidental skip between words. No completion is counted. |
| <kbd>Esc</kbd> | Snoozes the break. Use the arrow beside **Snooze** to choose a different delay. |
| Let the timer finish | Records one completed break. An optional end chime lets you know when to look back. |

**Automatic** starts the break on eligible sites. **Ask first** shows a small reminder and leaves your video playing until you choose Start. **Toolbar only** needs no site access and relies on you to start each break. An ellipsis on the icon means the break is waiting. Open the popup to see why.

### Video, meetings and quiet sites

BlinkBreak recognizes common playback pages on YouTube, Netflix, Prime Video, JioHotstar, Disney+, Hulu, Apple TV+, Vimeo and other services. It looks for one visible, finite video. Muted autoplay in common social feeds won't keep postponing a break.

Meeting protections include Google Meet, Zoom, Teams and Webex. BlinkBreak checks known call providers in other tabs before automatic delivery. Ordinary Slack and Discord chats can receive breaks while detected calls stay quiet.

Site detection is best effort. Custom players, embedded videos, live events and some calls can be hard to identify. Use the **bell** in the popup to quiet a site and its subdomains, or **Pause** before anything you can't interrupt.

### Make it comfortable

Open **Look & sound** to [preview the break](store-assets/v2.1/appearance.png), reduce motion or switch themes. Music and the end chime are both **off by default**. The [original instrumental loop](store-assets/v2.1/Still-Water.mp3) plays locally. Some pages require a click to start audio.

<details>
<summary><strong>See the first-run setup</strong></summary>

![Choose a break interval and whether to allow on-page reminders](store-assets/v2.1/onboarding.png)

</details>

## Privacy

No account, analytics or remote service. BlinkBreak keeps your preferences and a week of activity totals in your Chrome profile. Optional site access lets it display breaks, recognize protected pages and control supported playback. The separate computer activity permission can be removed at any time by turning off **Count time in other apps**. Smart timing uses event counts and timestamps. It doesn't record what you type, capture your screen or use your camera.

BlinkBreak is a reminder tool. It cannot tell whether you looked away or provide a medical assessment. Read the [privacy details](PRIVACY.md).

### Resource use

One Chrome alarm handles timing and recovery. The optional computer activity check shares that schedule. Hidden tabs suspend input tracking. While a break is due, the visible page uses one pending timeout to find a lull. Music is loaded only when played.

## Build and test

Use Node.js 20.19+ or 22.12+ and npm.

```sh
npm ci
npm run check
npm run package
```

Load `dist/` as an unpacked extension. The check runs TypeScript, lint, tests and production bundle validation. Packaging creates a versioned ZIP with the manifest at its root.

[Development](DEVELOPMENT.md) · [Architecture](ARCHITECTURE.md) · [Design decisions](REDESIGN.md) · [MIT license](LICENSE) · [DM Sans license](public/DM-Sans-LICENSE.txt)

Built by [Keshav Kunal](https://github.com/KeshKunal).
