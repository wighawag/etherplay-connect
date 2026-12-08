---
'@etherplay/connect': minor
---

`requestSignature(options?)`: `options.doNotStoreLocally` decides, for that sign-in, whether the origin account is stored. Without it the choice of the `connect()` or `ensureConnected()` that reached `WalletConnected` stands, as before; after an auto-connect on load no call had made one, so a confirm screen asking "do not ask again on this device" could not honour the answer.
