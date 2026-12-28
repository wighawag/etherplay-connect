---
'@etherplay/connect-core': patch
'@etherplay/dev-wallet-host': patch
---

The wallet host refuses an `origin` parameter that is not exactly an http(s) origin (`webOrigin` in `@etherplay/connect-core`), and only its development build contains the `?eruda` debug loader.
