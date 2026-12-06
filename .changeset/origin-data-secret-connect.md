---
'@etherplay/connect': minor
---

`account.dataSecret`: the root an app derives the keys of the account's data from (a synced store, an encrypted backup), for instance passed as the `privateKey` of a synqable store using `@synqable/waxdb`. 32 secret bytes as `0x`-prefixed hex, derived from the origin entropy beside the signer and the key set (`deriveOriginKeys` in `@etherplay/connect-core`), the same on every device and on both sign-in paths: a hosted account's mnemonic imported into a wallet signs in to the same one (pinned by `test/mnemonic-import-portability.test.ts`). It is a root, not a key: derive one key per purpose from it under labels of your own (HKDF-SHA256) and never sign or encrypt with it directly. Use it instead of `signer.privateKey` or a `keySet` key as that root. `deriveDataSecret` and `ORIGIN_DATA_SECRET_LABEL` are re-exported.

BREAKING: every account connected before this version signs in once more. The origin entropy is not stored, so a stored account cannot have the secret added: one without a `dataSecret` (or with a malformed one, or one equal to another of the account's private keys) is dropped on load and the connection rests on `Idle`; a wallet account signs `originKeyMessage` once more, a hosted account goes through sign-in again. An account returned by a wallet host that is not redeployed fails sign-in with `the wallet host is out of date` (`'wallet-host-out-of-date'`).

Deploy order: redeploy the wallet host first, then upgrade the apps. The signer and the key set do not change, so an app still on the previous version keeps working against the redeployed host.

The data secret follows the origin entropy, so it will change whenever the signer and the key set do (a later `keyVersion`, another operator of a Safe, a post-quantum root), and an app's data then has to be moved to the keys derived from the new one. Nothing changes it today.
