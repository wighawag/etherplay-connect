---
'@etherplay/connect': minor
'@etherplay/connect-core': minor
'@etherplay/dev-wallet-host': minor
---

Packaged apps can run hosted sign-ins in the user's own browser: `createConnection({systemBrowser})`. The wallet host sends every answer, refusals and cancellations included, back encrypted through `_etherplay_accounts.html`, which must be updated in apps that use it. While the app waits, `PopupLaunched` has the page's address as `signInUrl`, for a "copy the link" button. An answer that arrives after the app was restarted still signs in.
