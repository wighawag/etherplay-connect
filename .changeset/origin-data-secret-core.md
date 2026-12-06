---
'@etherplay/connect-core': minor
---

BREAKING (type): `OriginAccount` has a required `dataSecret`, and `deriveOriginKeys` returns it beside the signer and the key set. It is the root an app derives the keys of an account's data from (a synced store, an encrypted backup; first consumer `@synqable/waxdb`): `HKDF-SHA256(origin entropy, empty salt, "etherplay-connect origin data secret", 32 bytes)` as `0x`-prefixed hex, a sibling of the signer and of the key set, never derived from `signer.privateKey` or from a key-set key. New exports: `deriveDataSecret(originKey)` and `ORIGIN_DATA_SECRET_LABEL` (permanent: another label is another secret). Nothing else changes: the signer, the key set, every message and every signature are the same. `deriveOriginAccount` returns it, so a redeployed wallet host does, and both sign-in paths get the same one for the same account since both call `deriveOriginKeys`. See `plans/origin-data-secret.md`.
