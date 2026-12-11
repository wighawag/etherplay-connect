---
title: 'On a phone, the code screen focuses its field but the keyboard does not open until a cell is tapped'
slug: otp-keyboard-does-not-open-on-arrival
type: observation
status: spotted
created: 2026-12-10
source: the maintainer's report testing the email sign-in of demo.etherplay.io on Firefox for Android (Pixel 8a), recorded as jolly-roger `work` docs/plans/demo-fixes.md step DF20, skipped there on his word and noted here instead
note: filed beside the other notes in `work/notes/`, since `work/notes/observations` is a file in this repo.
---

# The code screen's keyboard waits for a tap

**Seen.** Signing in by email from a phone (Firefox for Android; the same is expected of iOS Safari and Chrome), the host's code screen opens with no keyboard. The keyboard comes only once the user taps one of the six cells.

**Not the cause one would guess.** `web/login/src/lib/mechanism/components/OTP.svelte` already focuses the field on arrival (`onMount` calls `inputRef?.focus()`, and `clear()` does again). The field has the focus; the platform does not open the keyboard for it. Mobile browsers open the on-screen keyboard only for a focus made while handling a user gesture (a tap, a key); a focus from a timer, a mount or a network answer (here, the code screen appears once the code has been sent) leaves the keyboard closed. So nothing in the page can simply force it.

**Directions, none tried.**

- Make the first tap the obvious one: when the screen arrives without a keyboard (a coarse pointer, `visualViewport.height` unchanged after the focus), show a large "Tap to enter the code" target over the cells, whose tap focuses the field inside the gesture. Cheap and works everywhere.
- Keep the gesture alive: focus the code field in the same tap that sends the code, before the request (a hidden field that becomes the code field, or the cells rendered in advance). iOS keeps the keyboard up across the swap only if focus never leaves a text field; fragile.
- Rely on the code arriving by paste or the platform's one-time-code suggestion (`autocomplete="one-time-code"` is already set), which needs no keyboard on iOS when the code comes by SMS, but this code comes by email.

**Related, for whoever works on it.** In jolly-roger's DF15, Firefox for Android left the opener tab with a wrong viewport when this popup's keyboard opened and closed while the opener still had its own keyboard up; the app now closes its keyboard before opening the popup. Whatever changes here should be checked on a phone, with the opener's layout looked at after the popup closes.
