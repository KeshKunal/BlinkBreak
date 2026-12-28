# Designing BlinkBreak for a long workday

## Findings from the previous build

| Situation | What went wrong | Change |
| --- | --- | --- |
| Reading or writing for a full session | An alarm first scheduled for 15 minutes could cross the ten-minute absence threshold. Even a present sample could add only five minutes. | Sample at most a minute apart while counting. Exercise the worker and scheduler together in tests. |
| Coming back from lunch | A due reminder could survive a long gap, making another break the first thing you saw. | Start fresh after a ten-minute sampling gap or sustained browser absence. Hold shorter absences. Offer Restart timer for breaks the browser cannot detect. |
| Finishing one paragraph | The old overlay could take focus. A control labelled as waiting for another pause actually snoozed for five minutes. Snoozes retained the full exposure target. | Let a corner reminder wait for a click. Show the actual delay and make that delay the target. Preserve automatic mode as an explicit option. |
| Presenting, watching video or switching tabs | The worker could replay an active overlay on newly loaded tabs without checking the destination. | Recheck the foreground tab, known hosts, user exclusions, fullscreen and video. Require delivery confirmation for automatic starts. |
| Declining broad page access | The timer could stall without a way to alert someone. | Count foreground browser time, signal with the toolbar badge and run breaks inside the popup. |
| Looking away | Changing prompts and animated marks asked for attention during the break. | Give one instruction per break, rotate it between sessions and offer a sound at the end. |
| Reviewing progress | An immediate early finish counted as success. The daily target was disconnected from the popup. | Credit elapsed timers once, show the target in the popup and keep seven days of local totals. |

## Comparable products

[LookAway](https://lookaway.com/) offers advance notice and postponement during calls, video and focused work. BlinkBreak offers an optional corner prompt. Its automatic mode distinguishes on-demand video that can pause from detected calls and live events that should continue.

[BreakTimer](https://breaktimer.app/) supports work hours and quick snoozing. BlinkBreak includes local working hours, overnight shifts and time-limited pauses that resume themselves.

[Time Out](https://www.dejal.com/timeout/) adjusts to time away and lets people choose how much a reminder interrupts them. BlinkBreak offers toolbar, prompt and automatic delivery, with user-selected quiet sites alongside built-in protections.

These are design references from product descriptions. No comparative usability trial was conducted. The goal is to make the browser-specific tradeoffs clear, particularly what still works with no page permission.

## Limits worth testing in real use

Browser focus and occasional input are estimates. A still reader and someone who has stepped away can look alike. A meeting in another app, a screen share or a player inside a cross-origin frame may be invisible. Known-host matching can also suppress ordinary browsing on those domains. Alarm wakeups may be delayed by Chrome or sleep. Completed timers measure elapsed break time, without measuring where someone looked.
