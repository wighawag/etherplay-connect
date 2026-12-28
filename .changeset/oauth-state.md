---
'@etherplay/connect-core': minor
'@etherplay/openfort': patch
'@etherplay/dev-wallet-host': patch
---

The wallet host refuses an OAuth callback for a sign-in that was not started in the same browser. `buildOAuthCallbackUrl` takes the `state` from the new `startOAuthState`, and a callback is checked with `isOAuthStateKnown`.
