# BlinkBreak privacy

BlinkBreak runs in the local browser profile. It has no account, analytics, ads, backend, crash reporter or remote configuration. The extension makes no network requests. Its code, artwork, font and optional synthesized cue are bundled locally.

## Local data

Chrome local extension storage holds settings, timer state and recovery timestamps, today's aggregate statistics and up to six prior local dates of aggregate statistics. These totals include completed and deferred counts, break duration and session timing. The weekly view excludes older dates. Older entries are pruned as state is saved. Quiet sites are hostnames you explicitly add, without paths or queries. Timer state can include a general reason for holding a reminder, such as video playback.

## Permissions

The extension needs storage and alarms. The toolbar mode uses browser window focus and timer state without injecting scripts. On-page reminders use optional scripting and HTTP/HTTPS host access requested through Chrome. Turn off **On-page reminders** in **Settings → Reminders** to remove this access. You can also manage permissions in Chrome.

With access, BlinkBreak checks the active URL transiently against protected sites and your quiet list. It checks visibility, focus, fullscreen and video playback. The popup can show a control for the current hostname. Browser-owned pages and other restricted pages use the toolbar.

Smart timing additionally uses event timestamps and rolling 30-second counts of typing, pointer activity, scrolling and clicks. The worker can request a snapshot at timer checks and when re-evaluating a reminder. A waiting page can signal a lull. Turning off Smart timing stops input listeners. Interaction snapshots and diagnostic traces stay in memory.

BlinkBreak does not record typed characters, form values, page text, pointer coordinates, page titles, browsing history, audio, camera images or screenshots. It does not monitor your eyes or other apps.

## Deletion

Remove quiet sites individually in Reminders. Uninstalling the extension normally removes its local storage. Clearing its local extension storage in developer tools resets it as well.

## Wellness scope

BlinkBreak provides general reminders. It does not diagnose, prevent or treat medical conditions. See the [MIT license](LICENSE) for warranty terms.
