---
'@etherplay/dev-wallet-host': minor
---

The prebuilt popup derives the key set from the origin entropy (`@etherplay/connect-core`'s `deriveOriginKeys`), as `@etherplay/connect` now requires: an account from an older build of this host is refused as out of date.
