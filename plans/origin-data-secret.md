# A data secret on the origin account

**Status**: decided with the human and built on branch `origin-data-secret` (2026-12-06). Ships as the next minors of `@etherplay/connect-core`, `@etherplay/connect` and `@etherplay/dev-wallet-host` (breaking for stored accounts, so a minor bump on 0.x). The questions put to the human, and the answers, are under "Asked of the human".

Scope: `@etherplay/connect-core` (the derivation, the account type), the wallet-host popup (`web/login` and the prebuilt one in `@etherplay/dev-wallet-host`, which need a rebuild and a redeploy, no source change), and `@etherplay/connect` (the wallet path, storage, the host-skew check, README). No contract, no message and no existing key changes.

Related: `plans/ed25519-keys-in-the-publication.md` and `plans/post-quantum-readiness.md` step 3 (the precedent this follows closely), `plans/signer-rotation-and-kill-switch.md`, `plans/erc1271-and-safe-sign-in.md`.

## The problem

An app that keeps a user's data on a server it does not trust needs a secret that every device of the account derives, to sign for that data and to encrypt it. The first consumer is `@synqable/waxdb`: a waxdb record belongs to an Ed25519 key, and waxdb's SPEC ("Keys") asks for that key to be derived for waxdb alone, under its own label, from a root that is not a key doing something else.

An origin account has nothing right to give it today:

- `signer.privateKey` sends transactions and signs delegations, so its public key is public. Anything derived from it falls with it once that key is recoverable from the public one (the argument of step 3 of the post-quantum plan, which moved the key set off it).
- A `keySet` key signs requests or decrypts messages for other services (missiv, the push server). Sharing a root with them lets one service's compromise or rotation reach the other, and links the user across them.
- The origin entropy is the right root, and is deliberately not kept: it reconstructs every key the origin could ever derive (`OriginAccount['signer']`).

## What is decided

### One more output of `deriveOriginKeys`, from the origin entropy

`deriveOriginKeys` returns a third value beside the signer and the key set:

```
dataSecret = HKDF-SHA256(ikm = originKey, salt = empty, info = "etherplay-connect origin data secret", 32 bytes)
```

`originKey` is the origin entropy (the 32-byte `keccak` of the account's signature over `originKeyMessage`). The shape is `delegated-identity`'s `deriveKeySet` (HKDF-SHA256, empty salt, one label per output), so the three outputs are siblings: none gives another, and none gives the entropy. It is NOT derived from `signer.privateKey` or from a key-set key, for the reasons above.

Exported from `@etherplay/connect-core` and re-exported by `@etherplay/connect`: `deriveDataSecret(originKey)` and the label, `ORIGIN_DATA_SECRET_LABEL`. The label is permanent once shipped: another label is another secret, so another owner for every app's data. A test pins the derivation to a value computed with `node:crypto`.

Because both sign-in paths call `deriveOriginKeys` on the same deterministic signature, the wallet host (`deriveOriginAccount`) and the wallet path (`requestSignature`) get the same data secret for the same account, and a hosted account's mnemonic imported into a wallet keeps its data. `test/mnemonic-import-portability.test.ts` pins that, as it does for the signer and the key set.

### It is a root for the app's data, not a key

Named and documented generically (`account.dataSecret`), not for waxdb. The rule, stated wherever it is documented: **an app derives one key per purpose from it, under labels of its own (HKDF-SHA256), and never uses it directly** as a signing or encryption key. That is what lets two uses in one app (the waxdb signing key, the waxdb payload key, a local-storage key) be independent of each other, and what `@synqable/waxdb` already does with the root it is given.

One secret per (account, origin), like the signer: two apps on two origins get unrelated secrets, and so cannot link a user or read each other's data.

### The account carries it, and the wallet host returns it

`OriginAccount.dataSecret`, 32 bytes as `0x`-prefixed hex, beside `keySet`. The app has to hold it: it syncs from its own page, on every debounced write, with nobody prompted, and a hosted account's entropy exists only in the popup at sign-in. So the popup returns it on the account, exactly as it returns `signer.privateKey` and the key set's private keys, and connect persists it with the account. The exposure is the same kind as theirs: each is a one-way function of the origin entropy, none of another.

Returned always, not only to an app that declares it wants it. An opt-in (a permission request) would make "is this stored account current" depend on what the app asked for, and an app adopting synced data later would have to sign every user in again anyway. The cost of always returning it is one more secret at rest beside two of the same class.

### A stored account without it signs in again

The entropy is not stored, so a stored account cannot have the secret added: it has to come from a sign-in. Same handling as the key set (the ed25519 plan, "Every previously connected account signs again"), at the same choke point, `isCurrentOriginAccount`:

- **On load**, a stored account with no `dataSecret`, or a malformed one, is dropped from both storages and the connection rests on `Idle`. A wallet account signs `originKeyMessage` once more (one prompt); a hosted account goes through sign-in again.
- **From the wallet host**, an account without one (an older popup) fails sign-in with the existing `wallet-host-out-of-date` cause, and is not stored. The popup is deployed before apps adopt this release. Unlike the key-set re-derivation there is no "together" constraint: the signer and the key set do not move, so an app on the previous connect keeps working against the redeployed host, and simply ignores the new field.

Unlike the key set, the secret cannot be VERIFIED on a stored account: nothing signed names it, and the entropy is gone. connect checks that it is present, is 32 bytes of lowercase hex, and is not one of the account's other private keys (`signer.privateKey`, the two key-set private keys), which catches the one wrong value an integration is most likely to put there. Everything else rests on the account having come from `deriveOriginKeys`.

### It follows the origin entropy, so it rotates with it

Asked by `plans/signer-rotation-and-kill-switch.md`: is the data secret per `keyVersion`? **Yes, and not by choice.** It is a function of the origin entropy of the version signed in, like the signer and the key set, for the reason that plan gives against an HD index: what a phished `originKeyMessage` signature hands the attacker IS the entropy, so the attacker holds that version's data secret too, and with it reads and rewrites the user's data. A data secret that survived a rotation would be one the attacker keeps. The only way to make it independent of the signer's version is a second signed message at every sign-in (a second wallet prompt), which is just as phishable.

The cost, accepted: a rotation changes every key an app derives from the secret. For waxdb that is a new owner, so an empty record and a client-side migration (waxdb SPEC, "Moving to a new key is client-side"). What the rotation mechanism (step 4 of the post-quantum plan) owes the app, recorded there and in the rotation plan:

- **The device that rotates migrates.** It holds the old account, so the old secret, until the new one arrives, and is the one place both exist without another authentication. It must offer the app both (or the app must take the old one before rotating) so the app can move its data to the new keys and retire the old record. This does not break "exactly one version's key leaves a session": the old secret is already in this device's storage.
- **A device arriving later** at the new version finds the migrated data. If no device migrated, it finds nothing on the server and pushes what it has locally (for synqable the device is the source of truth, the server a cache). Deriving an older version on demand to migrate costs one more authentication, as it does to read old direct messages.

The same holds for the two other rotations of that table:

- **A Safe** (`plans/erc1271-and-safe-sign-in.md`): the origin entropy comes from the operator owner's signature over `originKeyMessage(origin, safe)`, so the data secret does too. Nothing extra to build: a Safe sign-in that calls `deriveOriginKeys` gets it. A change of operator is a new data secret, and the new operator cannot derive the previous one: the Safe's data at that origin starts empty for them, as its direct messages are unreadable to them. To be said in the takeover confirmation.
- **The post-quantum transition**: the v2 root gives a new data secret, migrated the same way. Data already stored under keys derived from a v1 (ECDSA) root is readable by whoever later recovers the account's key, the same "harvest now, decrypt later" exposure as direct messages, and for the same reason nothing fixes it before wallets can produce a post-quantum root.

Under today's v1 root and `keyVersion` 0, none of this changes anything: there is one data secret per (account, origin).

## Asked of the human

Put to the human on 2026-12-06. That the secret exists, is HKDF of the origin entropy, is persisted beside `keySet`, and that an account without it signs in again, was decided before this plan (in the synqable session, `plans/waxdb-sync-adapter.md` there).

1. The name and the label: `account.dataSecret`, `deriveDataSecret`, label `etherplay-connect origin data secret`. The label is permanent. Answer: "ok, both as proposed".
2. Always returned by the wallet host and persisted beside `keySet`, rather than opt-in. Answer: "I agree".
3. Per `keyVersion` (follows the origin entropy), with the migration duty above. Answer: "ok".

## Order of work

1. connect-core: `deriveDataSecret`, the label, `deriveOriginKeys` and `deriveOriginAccount` return it, `OriginAccount.dataSecret`.
2. `@etherplay/connect`: the wallet path carries it, `isCurrentOriginAccount` requires it, the host-skew error, re-exports, README.
3. Rebuild and redeploy the wallet host (`web/login`) and the prebuilt popup of `@etherplay/dev-wallet-host`, before apps adopt the new connect.
4. Consumers, outside this repo: an app passes `account.dataSecret` as synqable's `privateKey` (jolly-roger), and `@synqable/waxdb`'s docs can name it as the root to pass.

## Tests

- `deriveDataSecret` matches HKDF-SHA256 computed with `node:crypto` for a fixed input (the pinned vector), and differs from the entropy.
- `deriveOriginAccount` returns the data secret of the origin entropy, which is not the signer's private key, not a key-set key, and not derived from the signer's private key; two derivations are identical; another origin and another account give another secret.
- The portability test: a wallet holding a hosted account's key signs in to the same data secret.
- A stored account (hosted or wallet) without a data secret, with a malformed one, or with one equal to one of its other private keys, is dropped on load and the app sees `Idle`.
- An account from a popup without a data secret fails sign-in with the out-of-date error; a current one signs in and is stored with it.
- The existing derivation, key-set, publication and storage tests still pass.
