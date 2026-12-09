---
'@etherplay/openfort': patch
'@etherplay/dev-wallet-host': patch
---

**Fix: the email sign-in no longer spins forever on a browser with a stale session.** With an expired Openfort session in storage, `@openfort/openfort-js` 1.x throws a TypeError (not a `SessionError`) from `user.get()`, after clearing the session. The provider rethrew it, so the sign-in stopped before the code was sent, the popup kept its spinner and said nothing, and only a second attempt worked. Any failure to read the stored session now means "sign in afresh": the session is cleared and the code is sent. A failure to start the sign-in signs out, so trying again asks for a code; either that or a failure to send the code returns to the email form with the reason in the banner, instead of a spinner or a "code on its way" screen for a code that never left.

**Fix: the consent page is readable in dark mode.** Its text was dark grey on the near-black page ("<origin> is asking for:" and the permission line); it now uses the dark scheme's colours, as the other screens do. The error banner is opaque, since at 0.9 opacity its white text fell below 4.5:1. A test checks WCAG AA contrast for the text colours the host's components set (placeholders aside), in both schemes, including the opacity of the rule and the nested rules around it.
