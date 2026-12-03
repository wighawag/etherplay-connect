---
'@etherplay/connect': minor
---

BREAKING: `account.keySet` is derived from the origin entropy (`deriveOriginKeys` in `@etherplay/connect-core`), no longer from `signer.privateKey`; the signer is unchanged. The wallet path and the wallet host share that one derivation, so a hosted account's mnemonic imported into a wallet signs in to the same signer and key set (pinned by `test/mnemonic-import-portability.test.ts`). An account whose key set is the 0.19/0.20 one (equal to `deriveKeySet(signer.privateKey)`) is outdated, like an account with no key set: a stored one is dropped on load and signs in again, and one returned by a wallet host that is not redeployed fails sign-in with `the wallet host is out of date` (`'wallet-host-out-of-date'`). Otherwise this device would keep publishing a different key set from every device that signs in afresh, while the services hold one key set per account.

Deploy order: redeploy the wallet host and upgrade every app on connect 0.19/0.20 that uses that host TOGETHER. An app left on 0.19/0.20 accepts the redeployed host's accounts (their signature verifies) while its own wallet path still derives the old key set, so a hosted user who imports the mnemonic into a wallet would get the same signer but a different key set in that app.

Direct messages encrypted to an account's 0.19/0.20 key set stay readable: the signer is unchanged, so that key set is still `deriveKeySet(signer.privateKey)`, which an app can derive from the signed-in account to decrypt old messages.
