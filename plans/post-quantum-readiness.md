# Post-quantum readiness

**Status**: proposed (2026-12-03). Steps 1 and 2 are their own plans (`plans/erc1271-and-safe-sign-in.md`, `plans/chain-aware-account-verification.md`) and are to be built now; step 3 is done (see below); the rest is not started.

Numbering, used throughout: **v1 / v2 name the derivation ROOT** (v1: an ECDSA signature, today; v2: a deterministic post-quantum signature). **`keyVersion` 0..n is the rotation counter** of `plans/signer-rotation-and-kill-switch.md`, within a root. Today is v1, `keyVersion` 0.

## Where Ethereum is going (as of this writing)

Sources: EIP-8141 (https://eips.ethereum.org/EIPS/eip-8141) and Project Eleven's write-up of it as specified in October 2026 (https://research.projecteleven.com/articles/frame-transactions-post-quantum-ethereum). The spec is still moving; recheck before acting on any detail.

- On the execution layer, post-quantum means **accounts with code**. An EOA address is `keccak(secp256k1 pubkey)`, so nothing can verify a post-quantum signature for it unless it gets code.
- An EOA that gets code (7702, or a frame-transaction `VERIFY` frame) still has its ECDSA key, which keeps full authority. Its public key is exposed by its first signature, so it is only safe once the protocol can **deactivate** that key. Proposals exist; none is scheduled.
- **EIP-8141 frame transactions** (scheduled for Hegotá per the article) remove ECDSA from the transaction envelope: an account's own `VERIFY` frame validates, anyone can relay, batching and sponsorship are native. The protocol verifies only secp256k1 and P256 itself; post-quantum signatures travel as `ARBITRARY` bytes and are verified by account code. They are kilobytes, calldata is floored at 64 gas per byte, and public-mempool validation is capped (`MAX_VERIFY_GAS = 100_000`), so the cost of post-quantum verification is still open.
- The emergency plan (Vitalik, "How to hard-fork to save most users' funds in a quantum emergency"): disable ECDSA, let users recover by a STARK proof of knowing the BIP-32 seed behind their address.

## Where Etherplay Connect stands

- **Root secret is hash-based.** Accounts come from entropy, then mnemonic, then BIP-32 (`connect-core/src/index.ts`). That is the case the emergency recovery covers. Good, and worth keeping.
- **Origin keys are `keccak(ECDSA signature)`** (`deriveOriginAccount`, and `requestSignature` on the wallet path). Two problems: it relies on ECDSA being deterministic (RFC 6979), which randomised post-quantum schemes (Falcon, hedged ML-DSA) are not; and recovering the account key recovers every origin key.
- **Delegation is `ecrecover`-only.** Fixed by the 1271 plan.
- **Off-chain identity proofs** (the publication signature checked by missiv and the push server) are `ecrecover`-only and chain-free. An account whose authority is code needs a chain to be verified, so a post-quantum account will too. Decided: the chain is the verifier's configuration, never part of the message, so EOA proofs stay chain-free. See `plans/chain-aware-account-verification.md`.
- **The key set is classical too.** Ed25519 and X25519 (`plans/ed25519-keys-in-the-publication.md`). X25519 is the one with a deadline before a quantum computer exists: direct messages stored at missiv today can be decrypted later ("harvest now, decrypt later").
- **Session/origin signers** are scoped, revocable, and short-lived in practice. Lowest priority to make post-quantum.

## The transition: every derived key is remade, the account address is not

Yes, at the transition every signer has to be remade, and more than the signer. What survives and what does not:

- **The account address survives.** An EOA upgrades in place (7702 now, frame transactions later) to code that verifies a post-quantum signature; a Safe already is code. Everything keyed by address carries over: game state, delegations granted TO the account's name, the missiv identity, push registrations. This is what makes the transition a rotation and not a migration, and it is why chain-aware verification has to exist first: after the upgrade, the only thing that can vouch for the account is its code.
- **Everything derived from an ECDSA signature is lost to the attacker**, and must be remade: every origin signer, every key set, for every `keyVersion` (`plans/signer-rotation-and-kill-switch.md`). The account's public key is public (any transaction it sent, and the publication signature itself reveals it), so a quantum attacker recovers the ECDSA private key and re-signs `originKeyMessage(origin)` and every version message after it. Rotating to the next `keyVersion` does NOT help here: the next version is also derived from an ECDSA signature. The new keys need a **post-quantum root**.
- **Old ciphertexts are lost too.** Direct messages encrypted to the old X25519 keys are readable by whoever derives those keys, so by the attacker after the transition. Nothing done at the transition fixes that; only moving encryption earlier would (open question below).

Where the post-quantum root comes from. **Constraint: one derivation for every mechanism, the one a wallet can run.** The hosted and mnemonic accounts are a BIP-39 mnemonic precisely so a user can import it into MetaMask later and keep everything: the same account (index 0), and, because MetaMask's `personal_sign` over `originKeyMessage(origin)` is the same deterministic (RFC 6979) signature the host computed, the same origin signers and key sets. So hosted and mnemonic accounts must never use a derivation a wallet cannot reproduce from the same account, and the root is always **per account** (an address, not a mnemonic: one mnemonic holds many accounts).

That rules out what an earlier draft of this plan proposed (HKDF from the account entropy for hosted and mnemonic accounts only): after an import into MetaMask, the user would lose every signer and key set. And it means **no mechanism gets a post-quantum root before wallets do**, since a wallet that only holds an ECDSA key cannot produce a secret that outlives that key: anything it computes is a function of the private key, which a quantum attacker recovers from the public key.

So the root is versioned, and every mechanism moves together:

- **v1, today, everyone:** `keccak(personal_sign(originKeyMessage(origin)))` by the account's ECDSA key. Not post-quantum.
- **v2, when wallets hold post-quantum keys:** the same shape with the account's post-quantum key: `keccak(pqSign(originKeyMessage v2))`. This works only with a **deterministic** post-quantum signature (ML-DSA in its deterministic variant, or SLH-DSA; not Falcon, which is randomised), and a post-quantum signature that is never published is a secret no public key reveals. The host computes the same from the mnemonic, provided the post-quantum key is derived from the mnemonic per account the way wallets will derive it (no standard path exists yet; to be followed, and pushed for). An alternative wallets might offer instead is an app-scoped entropy RPC (EIP-1775 "App Keys" proposed one; MetaMask Snaps have `snap_getEntropy`, but per SRP rather than per account, and Snap-only): the same idea with fewer steps, if it materialises per account.

What stays true across versions, and is cheap to get right now:

- **The key set must be derived from the origin entropy, not from the origin signer's private key** (connect-core 0.8 and connect 0.19/0.20 derived it from `originAccount.privateKey`). The origin signer sends transactions and signs delegations, so its public key is public: under v2, a key set derived from its private key would still fall to a quantum attacker even though the root no longer does. Under v1 it makes no difference either way. The ed25519 release had shipped already, but with no production user, so it is changed as a breaking re-derivation now (step 3).
- **The version is explicit** in the derivation (the `keyVersion` line of `plans/signer-rotation-and-kill-switch.md`, or a scheme line beside it), so v2 is a new message, never a reinterpretation of an old one.
- (The hosted path's custody chain was checked and is post-quantum safe as far as it goes: Openfort's Shamir split, AES-256 at rest and hybrid `X25519MLKEM768` TLS on `api`, `shield` and `embed.openfort.io`, checked with `openssl s_client` on 2026-12-03. The weak link is only the ECDSA root above, the same as everyone's. A separate leak found while checking, `generateKey` logging the root signature and the exported private key, is fixed: `work/notes/openfort-generatekey-logs-root-secret.md`.)

The transition is then the **same rotation** as the two others already planned, with a different derivation root, so it should be built as one mechanism:

| rotation                                          | trigger                                  | new root                                                               |
| ------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| compromise (`signer-rotation-and-kill-switch.md`) | the user, after a phished signature      | next `keyVersion` message, still ECDSA                                 |
| Safe operator takeover (1271 plan)                | another owner signs in as the Safe       | that owner's ECDSA signature                                           |
| post-quantum transition                           | the account's code stops accepting ECDSA | v2 root: deterministic post-quantum signature, every mechanism at once |

All three run the same steps: derive the new signer and key set; have the ACCOUNT authorise the new publication (1271 for an upgraded account); re-register at missiv and the push server (missiv already keeps replaced key sets); re-issue on-chain delegations and revoke the old signer's (the kill switch); keep the old key sets derivable or stored so old direct messages stay readable to the user; and let other devices discover the rotation (`withdrawn` on chain, or the services' current key set differing from the one this device derives).

And the user-facing rule that matters most: **upgrade before it is needed.** The upgrade itself (a 7702 authorisation, or a first frame transaction) is authorised by the ECDSA key, so it is only trustworthy while ECDSA still is. After a quantum computer exists, the only way back in is the emergency STARK recovery, which covers seed-derived accounts (ours) but not everyone.

## The demo

A `post-quantum` route in `demoes/sveltekit`, on a local chain (hardhat supports 7702), with local missiv and push from jolly-roger's notifier stack, showing one user through the transition:

No real wallet holds post-quantum keys yet, so the demo plays the future wallet itself: a **demo wallet** (an injected EIP-1193 provider in the page, or the dev wallet host) that holds a mnemonic and, per account, both the ECDSA key and an ML-DSA key derived from the mnemonic, and answers a `pq_sign`-style request with a deterministic ML-DSA signature (`@noble/post-quantum`). The host's mnemonic path runs the same code, which is the point: the same mnemonic gives the same v2 keys in the host and in the wallet.

1. Sign in with the demo wallet (v1, ECDSA root, exactly today's wallet path). Post a greeting through the delegated signer; send a direct message to a second demo user.
2. **Upgrade the account**: a 7702 authorisation pointing the EOA at a demo post-quantum account implementation, whose `isValidSignature` verifies ML-DSA (ZKNOX's ETHDILITHIUM verifier, or ETHFALCON for Falcon; whichever is practical to deploy locally) and rejects ECDSA. The ML-DSA key is generated deterministically from the same mnemonic (`@noble/post-quantum` in the page).
3. Show what breaks, honestly: missiv and the push server now reject the old publication (code decides, and the code says no); the game's `UsingDelegation` refuses new ECDSA-signed registrations for this account; the old signer is still registered on chain until revoked.
4. connect detects it and offers **"refresh your keys"**: the v2 derivation (a deterministic ML-DSA signature over the v2 origin message), a publication signed with ML-DSA and verified through 1271 by both services, new delegation, old signer revoked. The greeting flow works again, and the old direct messages are still readable.
5. Flip the verifiers to `'ecdsa-rejected'` and show what a non-upgraded EOA user sees: a clear "upgrade your account" state, not a broken app.
6. Sign in with the same mnemonic through the host (mnemonic mechanism) and get the same v2 signer and key set: portability survives the transition.
7. A MetaMask user runs steps 1 to 3 and is told plainly that their wallet cannot yet produce post-quantum keys.

Frame transactions replace step 2's 7702 authorisation once a local client supports them; the rest of the demo stays as is, which is the point of building on 1271.

## Steps

1. **ERC-1271 in `@etherplay/delegation`** and a Safe sign-in. See its plan. Useful now, and the shape every post-quantum account will take.
2. **Chain-aware verification** in `delegated-identity`, missiv and the push server. See its plan. The verifier half of the transition is its `'ecdsa-rejected'` policy.
3. **Now, with the ed25519 release: derive the key set from the origin entropy, and make the derivation version explicit.** No behaviour change under v1; it is what lets v2 protect the key set. See "Where the post-quantum root comes from".

   - Key set: done on branch `key-set-from-origin-entropy` (2026-12-03): `deriveOriginKeys` in `@etherplay/connect-core` is the one derivation both the wallet host and the wallet path call; `test/mnemonic-import-portability.test.ts` in `@etherplay/connect` pins that a wallet holding a hosted account's key signs in to the same signer and key set (and fails when the wallet path derives the key set from the signer's private key). Follow-ups outside this repo: `delegated-identity`'s `deriveKeySet` parameter name and docs ("origin private key"), and the wording of missiv's ADR-0004 §1, which say the same.
   - Version: no change needed. Today's message (v1 root, `keyVersion` 0) is `originKeyMessage` byte for byte, and every later message, any `keyVersion` above 0 and the v2 root, is a distinct message with its own labelled line (`plans/signer-rotation-and-kill-switch.md`, "A new signed message per version"). Adding a version line to today's message now would move every signer for nothing.

4. **One rotation mechanism** for the three triggers in the table above: `keyVersion` and derivation root in the API, the account-authorised re-publication, re-registration, revoke, old-key retention, cross-device discovery. Then the post-quantum demo. It also moves the data secret (`plans/origin-data-secret.md`), which follows the origin entropy like the signer and the key set: the rotating device must let the app migrate its data from the keys of the old secret to those of the new one, and data stored under a v1 root has the same "harvest now, decrypt later" exposure as direct messages.
5. **Keep secp256k1 behind `AccountGenerator`.** Audit for code outside it that assumes an account is a secp256k1 key that can `signMessage` (address derivation, public-key publication, `SignatureUtils`). No behaviour change; it makes a second account type possible later.
6. **When EIP-8141 is final: prototype a frame-transaction account backend.** The user's account validates in `VERIFY`, accepting the origin signer only for calls to the one contract it was granted for (read with `FRAMEPARAM`). Then `msg.sender` is the user's account and an adopting contract needs no `onBehalfOf` and no `UsingDelegation`. That is a second backend beside `@etherplay/delegation`, not a replacement: plain EOAs remain. Worth an ADR once the spec settles.

## Not doing

- A wholesale move to smart-contract accounts now. Nothing on mainnet requires it before Hegotá, and steps 1 to 3 remove the parts of the design that would make the move hard.
- Post-quantum session signers as a separate project. They come out of the rotation with a post-quantum root, or disappear into the account's `VERIFY` frame (step 6).

## Open questions

- **Post-quantum encryption of direct messages: deferred until the v2 root.** Wallet users must be supported the same way as everyone, and no wallet can give them a post-quantum root today, so an ML-KEM key now would protect nobody's conversations with a wallet user and nobody's at all once hosted users import into a wallet. The format is ready for it when v2 exists (missiv's key sets are algorithm-tagged and messages name their `scheme`, per its ADR-0004), and the cost is measured below: compute is negligible, about 1 KB per conversation. The one way to get it sooner is a root outside the wallet (missiv's note: passkey PRF, or random device keys), which gives up "every device derives the same key" and wallet portability; not pursued.
- **Pushing wallets.** Nothing here moves until wallets hold post-quantum keys with a deterministic signature, or offer per-account app entropy. Worth raising with MetaMask and in the relevant EIP discussions, since every app with this pattern (signature-derived keys, which is common) is in the same position.

## Measured cost of ML-KEM (2026-12-03)

Node 24.19, AMD Ryzen 9 9955HX, single thread, `@noble/post-quantum` 0.7.1 and `@noble/curves`; mean per operation after warm-up. Mobile browsers will be several times slower.

| operation                                              | time             |
| ------------------------------------------------------ | ---------------- |
| X25519 agreement, JS (noble)                           | 0.63 ms          |
| X25519 agreement, WebCrypto                            | 0.032 ms         |
| ML-KEM-768 key generation from seed, JS                | 0.15 ms          |
| ML-KEM-768 encapsulate, JS                             | 0.25 ms          |
| ML-KEM-768 decapsulate, JS                             | 0.22 ms          |
| ML-KEM-768 encapsulate, WebCrypto (Node, experimental) | 0.021 ms         |
| ML-KEM-768 decapsulate, WebCrypto (Node, experimental) | 0.027 ms         |
| ML-DSA-44 sign / verify, JS (for comparison)           | 3.1 ms / 0.69 ms |

Sizes: ML-KEM-768 public key 1184 B (X25519: 32 B), ciphertext 1088 B. ML-DSA-44 public key 1312 B, signature 2420 B (Ed25519: 32 B and 64 B).

Reading:

- **Compute is negligible.** ML-KEM in pure JS is faster than the X25519-in-JS fallback missiv already accepts on old browsers. Browsers have no WebCrypto ML-KEM yet as far as known (not verified); JS is fine at these numbers.
- **Size is the cost.** +1184 B per key set in the publication and missiv's key directory, and +1088 B per encapsulation. Per message that would roughly double small messages; per conversation (or per sender-key / MLS epoch, as missiv's note proposes) it is about 1 KB once.
- **The protocol shape is the real work.** ML-KEM is a KEM, not a static Diffie-Hellman: `pairwise-v1`'s "both sides derive the secret from two static keys" does not exist for it. Someone sends a ciphertext once, so it needs a new scheme and missiv's key-envelope table.
- **Signatures are a different trade.** ML-DSA would add 2.4 KB to every signed message for protection against forgeries that need a quantum computer at signing time. Not worth it before the transition; missiv's ADR-0004 already says so.
