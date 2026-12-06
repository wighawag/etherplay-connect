# ERC-1271 delegation and a Safe sign-in demo

**Status**: proposed, to be built (2026-12-03). Safe is the first contract account to support, chosen partly because it exercises the chain-aware verification in `plans/chain-aware-account-verification.md` end to end, which every post-quantum account will need too.

Scope: `@etherplay/delegation` (contract + vectors), `@etherplay/connect` (a contract-account sign-in path), `demoes/sveltekit` (the demo). Outside this repo, for messaging and push to work with a Safe: `delegated-identity`, missiv, push-notification-server and etherfold's trigger service (see "Off-chain services"). The on-chain half (steps 1 to 3 of "Order of work") ships without them.

Related: `plans/post-quantum-readiness.md`, of which this is step one. ERC-1271 support is useful today (Safe, smart wallets, passkey wallets) and is also the shape every post-quantum account will have, since a post-quantum account is by definition an address with code.

## The goal

A user whose account is a **Safe** signs in to an Etherplay app and gets a working origin signer, with the delegation credential signed **by the Safe**, so that a game contract records the Safe as the acting account.

Two Safe shapes must work and be demonstrated:

1. **1-of-1**: one owner, a MetaMask EOA. Signing in costs that owner one or two prompts, nothing else.
2. **M-of-N, M > 1** (demo with 2-of-2 and 2-of-3): the owner who signs in cannot complete the credential alone. Other owners have to approve, possibly later, possibly from another machine.

Assumption agreed for this work: **every owner is an EOA driven from MetaMask** (or any injected wallet). Nested Safes as owners, passkey owners and module-based signers are out of scope, though nothing here should rule them out.

## Why today's code cannot do it

Two separate walls.

**The contract.** `Delegation.registerViaSignature` verifies with `ecrecover` only (`packages/etherplay-delegation/contracts/Delegation.sol`, the "THE OWNER MUST BE A KEY" paragraph). A Safe can still use `register` by sending a transaction, which the comment offers as the contract-account path. That path is real but poor for this case: it needs a Safe transaction that an owner executes and pays gas for, on every chain and for every contract, which is exactly the per-contract friction delegation-by-signature exists to remove. With 1271, the owners sign, and the origin signer (or any relayer) submits and pays, like it does for an EOA today.

**The sign-in derivation.** On the wallet path the origin key is `keccak(signature over originKeyMessage(origin))` (`packages/etherplay-connect/src/index.ts`, `requestSignature`). That treats a signature as a secret. For a Safe it is not one:

- A Safe message signed through Safe{Wallet} is stored in the **Safe Transaction Service**, which serves it to anyone who asks. The key would be public.
- An M-of-N signature depends on which M owners signed and in what encoding, so it is not reproducible.
- A message approved on chain (`SignMessageLib`, `signedMessages[hash]`) has no signature bytes at all.

So a Safe must never be asked to sign `originKeyMessage`. The origin key has to come from somewhere else.

## Design

### Contract: code decides, otherwise `ecrecover`

The same rule as the off-chain verifier (`plans/chain-aware-account-verification.md`, "The order of checks"), and deliberately NOT OpenZeppelin's `SignatureChecker` order (`ecrecover` first):

1. If `owner.code.length > 0`, `staticcall` `isValidSignature(bytes32 digest, bytes signature)` and accept only on the exact magic value `0x1626ba7e`, with returndata length checked. No `ecrecover` fallback.
2. Otherwise `ecrecover` (with the existing malleability and zero-address checks in `SignatureUtils`) must return `owner`.
3. Otherwise reject with the existing error.

Why code first: `UsingDelegation` is compiled into game contracts and cannot be reconfigured later. With `ecrecover` first, an account that upgraded to post-quantum code would still be impersonable at every such game by whoever recovers its old ECDSA key, forever. With code first, the upgrade protects it at every game, as soon as the old key can no longer act: until the protocol deactivates ECDSA, a 7702 account's old key can still re-delegate the account to other code, so the protection is complete only once that key is deactivated. The cost: a 7702 account whose implementation lacks 1271 cannot use the signature route; it still has `register`, since it can send transactions.

A plain EOA after the protocol deactivates ECDSA is still accepted by step 2. That cannot be fixed in the contract without knowing about the deactivation, so it is the protocol's problem, and adopters recompile when it lands. Note it in the contract docs.

`digest` is the existing EIP-191 `delegationDigest(terms)`, unchanged. That is what a Safe's `CompatibilityFallbackHandler.isValidSignature(bytes32, bytes)` expects: it wraps the hash into a `SafeMessage` EIP-712 hash bound to the Safe address and chain, then runs `checkSignatures`, or for an empty signature checks `signedMessages`. To verify against the Safe version actually deployed (1.4.1 and 1.5.0 differ in `checkSignatures`), not assumed.

Things to settle in review:

- `staticcall` so the callee cannot write, and a gas cap or not. OpenZeppelin does not cap; a cap would break legitimate expensive verifiers, which is exactly what post-quantum verifiers will be. Lean: no cap.
- Revocation is unaffected: `Withdrawn` is per (owner, delegate) and is checked before the signature.
- The "THE OWNER MUST BE A KEY" comment is rewritten, not deleted: it should say why both paths exist now.
- **ERC-6492** (signatures from an account that is not deployed yet) is out of scope on chain: the account can be deployed before registering. Off chain it is supported (see the verification plan), because off chain is where an undeployed account first needs an identity.
- New vectors: at least one 1-of-1 and one 2-of-3 Safe signature in `vectors.json`, so the TypeScript side that builds Safe signatures is pinned to the contract that verifies them, as for the EOA case.

Bump: minor for `@etherplay/delegation`. Adopters recompile; storage layout is untouched (no new state).

### The origin key: derived from the OWNER, authorised by the SAFE

**Constraint: one origin signer per account, Safe included.** The origin signer is not only the on-chain delegate. Its key set (Ed25519 signing, X25519 encryption, derived beside it from the same origin entropy, `deriveOriginKeys`, see `plans/ed25519-keys-in-the-publication.md`) is the account's identity at missiv and at the push server, as integrated on jolly-roger's `with/messaging` and `with/push-notifications` branches (`web/src/lib/push/sources.ts`, `publicationSigner`). Those services assume one current key set per account: a direct message is encrypted to the account's one X25519 key, and push registration replaces the device's previous account. Two owners of one Safe holding two signers would mean two competing publications for one address, and direct messages readable on only one of them. So a Safe has **one** signer, like an EOA does.

There is no secret all owners of a Safe share, so one signer per Safe means one owner holds it. Proposal: **the operator owner.**

- The owner who signs in signs `originKeyMessage(origin, safe)` with their own EOA, through `personal_sign`, exactly as the wallet path does today. Including the Safe address keeps that owner's own EOA account and the Safe from sharing a signer at the same origin. The signature never leaves the browser, so it stays a secret, and that owner re-derives the same signer on any device.
- The account address the app sees is the **Safe**. The signer (and its key set) is the derived key. That owner is the Safe's **operator** at this origin.
- The Safe, not the operator, authorises the signer: the publication signature and the delegations are **Safe signatures** (see "Off-chain services" below for the publication).
- `getDelegation` for a Safe account produces a Safe signature over `delegationMessage({delegate: signer, contract, chainId, deadline})`, which the game submits to `registerDelegateViaSignature(safe, signer, deadline, sig)`.

When a **different owner** signs in as the Safe, they derive a different signer. That is a **change of operator**, which is a rotation, and connect must treat it as one, never as a silent second signer:

- connect detects it (the Safe's current publication names a key set that is not the one this owner derives) and asks the user to confirm taking over, saying what it costs;
- the new key set needs a new Safe-approved publication, and each delegation a new Safe-approved signature;
- direct messages encrypted to the previous key set stay unreadable to the new operator;
- the Safe's app data at that origin starts empty for the new operator: the data secret (`plans/origin-data-secret.md`) comes from the same owner signature as the signer and the key set, so the new operator has another one and cannot derive the previous one;
- the previous operator's signer still holds its on-chain delegations until they are revoked (the kill switch in `plans/signer-rotation-and-kill-switch.md`, run by the Safe).

The same last point applies when the operator is **removed as an owner**: the Safe's remaining owners must rotate and revoke. Must be in the user-facing docs.

Rejected alternatives:

- _A signer per (Safe, owner)._ What this plan first proposed. Breaks the one-key-set-per-account assumption of missiv and the push server, for the reasons above.
- _A random per-device key authorised by the Safe._ Every new device or cleared storage is a rotation needing a fresh multi-owner approval, and it breaks the "same key set on every device" property the ed25519 plan relies on.
- _Sharing the operator's key with other owners_ (encrypted to each owner's own derived X25519 key, so any owner can act as the Safe from their own wallet). Possible later and compatible with the above; not needed while one owner operates a Safe, which is the expected case.

### Producing the Safe signature

Two integration shapes, and the demo should do **A**, because it is what "the owner controls the Safe from MetaMask" means and it runs fully locally:

**A. MetaMask connected directly; the app builds the Safe signature.** The user connects MetaMask and names (or picks, via the Transaction Service's "Safes by owner" lookup on public chains) the Safe to act as. The app reads `getOwners()` and `getThreshold()`, then asks the connected owner for `eth_signTypedData_v4` over the `SafeMessage` typed data. For 1-of-1 that one signature is the Safe signature. For M-of-N the app needs the others:

- **Locally / simplest**: the app collects them itself. The user switches MetaMask to the second owner account and signs. The app sorts signatures by owner address (Safe requires ascending order) and concatenates. This is the path the e2e test drives.
- **Real async multisig**: the app proposes the message to the Safe Transaction Service (`POST /safes/{safe}/messages/`), other owners confirm it in Safe{Wallet} or any client, and the app polls until `confirmations >= threshold`, then uses the service's `preparedSignature`. Sign-in for that owner stays in a visible **"waiting for co-owners"** state, and must survive a reload while waiting.
- **On-chain approval**: one owner executes a Safe transaction calling `SignMessageLib.signMessage`; afterwards the empty signature `0x` verifies. Worth supporting in the contract tests because it is free once 1271 works, not worth a UI.

Protocol Kit (`@safe-global/protocol-kit`, `@safe-global/api-kit`) can do the typed-data and service plumbing. Decide in implementation whether the dependency earns its weight versus ~100 lines with viem; either way it stays out of `@etherplay/connect`'s core bundle (a separate entry point or an optional package such as `@etherplay/safe`).

**B. Safe{Wallet} connected over WalletConnect.** Safe{Wallet} itself handles owner collection and returns the final signature to `personal_sign`. Free once 1271 is in the contract, but only on chains Safe{Wallet} hosts, and Safe{Wallet} cannot do step one of our sign-in (an owner-private `originKeyMessage` signature), since anything it signs as the Safe goes to the Transaction Service. Out of scope for this plan beyond documenting why.

### Off-chain services

The publication signature must verify for a Safe at missiv, the push server and the trigger service. That is the general chain-aware verification in `plans/chain-aware-account-verification.md` (identity chain per domain, `verifyAccount` in `delegated-identity`, code decides, caching, the "valid now" question). Nothing in it is Safe-specific; Safe is simply the first account type to need it, and the integration check below is its end-to-end test.

Rejected: having the operator's EOA sign the publication instead of the Safe. Services would see the owner's address, not the Safe's, so the messaging identity would not be the Safe's at all.

### Connection state

The wallet path's connection steps grow one branch, kept visible to apps:

- after `WalletConnected`, an optional **"which account"** choice (the EOA itself, or a Safe it owns);
- for a Safe, `WaitingForSignature` covers the owner's `originKeyMessage` prompt as today;
- then, if the Safe's current publication names another key set, an **operator takeover** confirmation (see "The origin key");
- then a **Safe approval** step for the publication and the declared delegations, which for M-of-N is "waiting for co-owners" and must survive a reload. Messaging and push cannot work before the publication is approved, so for a Safe this belongs at sign-in, not on demand;
- `getDelegation` for an M-of-N Safe can resolve much later than a normal call, and must be cancellable. Either it gets its own pending state in `pendingRequests` (per ADR 0001, every wallet prompt is announced) or it returns a handle the app can show progress for. Decide when implementing, and add an ADR if the shape of `getDelegation` changes.

## Demo and tests

**Contract tests** (`packages/etherplay-delegation/test/solidity`, hardhat 3): deploy the Safe singleton, proxy factory, `CompatibilityFallbackHandler` and `SignMessageLib` locally (from `@safe-global/safe-smart-account` artifacts), then cover:

- 1-of-1: valid; wrong owner; signature for a different contract, chain or deadline fails.
- 2-of-3: valid with 2 owners; fails with 1; fails with owners unsorted; fails with a non-owner as one of the two.
- on-chain `signedMessages` approval with empty signature.
- EOA path unchanged; a 7702-style account with code and no 1271 is REJECTED on the signature route (code decides) and can still use `register`; a 1271 account that rejects an ECDSA signature from its own former key is not let in by any fallback.
- a malicious 1271 contract that returns the magic value only sometimes, reverts, or returns short data.

**Demo** (`demoes/sveltekit`, new route `safe`): against a local chain, with a deploy script that creates a 1-of-1 Safe and a 2-of-3 Safe owned by accounts the README tells you to import into MetaMask. The page signs in as either Safe, shows the waiting-for-co-owners state for the 2-of-3, and then registers the delegate at a toy `UsingDelegation` contract and performs one action that records the Safe as the acting account.

**Messaging and push**: run jolly-roger's `integration` branch (which carries `with/messaging` and `with/push-notifications`) against the local Safe, signed in as the 1-of-1 Safe: send and receive a direct message, receive a push. Then sign in as the same Safe from a second owner and check the takeover is announced and the previous key set stops working at both services.

**Testnet variant** (manual, documented in the demo README): the same against a Safe on Sepolia, with the second approval made from Safe{Wallet} through the Transaction Service. That is the only check that the async path works with the real service.

**E2E**: the local 1-of-1 and 2-of-3 flows, driving the injected wallet the existing e2e setup uses.

## Order of work

1. Contract 1271 support, Safe contract tests and vectors. Shippable alone: anyone can already hand-produce a Safe signature.
2. Operator-derived signer for a Safe account, operator-takeover detection, and Safe signature production with local collection (shape A, local).
3. Demo route with local 1-of-1 and 2-of-3, plus e2e. On-chain only at this point (delegation), no messaging or push.
4. Chain-aware verification (`plans/chain-aware-account-verification.md`, its steps 1 and 2): `delegated-identity` `verifyAccount`, then missiv, push-notification-server and the trigger service. Can run in parallel with 1 to 3.
5. jolly-roger integration check with a Safe (messaging, push, takeover).
6. Transaction Service async path, waiting state, testnet demo.

## Open questions

- Batching the approvals: at sign-in an M-of-N Safe must approve the publication plus one message per declared delegation, each a separate co-owner confirmation through the Transaction Service. One Safe transaction calling `SignMessageLib.signMessage` for all of them (through MultiSend) turns that into one confirmation, at the cost of gas. Worth offering for M-of-N; decide after the local demo shows how bad the separate prompts are.
- Which Safe versions to support: lean 1.4.1 and 1.5.0, the versions Safe currently deploys.
- Package boundary: Safe plumbing in `@etherplay/connect` behind an entry point, or a separate `@etherplay/safe`?
