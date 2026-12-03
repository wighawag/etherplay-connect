# Chain-aware account verification (delegated-identity, missiv, push)

**Status**: proposed, 2026-12-03. To be built now, with Safe sign-in (`plans/erc1271-and-safe-sign-in.md`) as the first account type that exercises it, and frame-transaction / post-quantum accounts (`plans/post-quantum-readiness.md`) as the ones it must not get in the way of.

Scope: `delegated-identity` (the verifier), missiv (server and client), push-notification-server, etherfold's trigger service, and the apps that configure them (jolly-roger's `with/messaging` and `with/push-notifications`). `@etherplay/connect` only produces proofs and is not touched by this plan.

## The problem

Every off-chain service that accepts "this key set speaks for account A" checks the publication signature with `ecrecover` (`delegated-identity`'s `recoverAccount`, `verifyRequest`), with no chain access. That only works while an account's authority is a single secp256k1 key. It stops working for every account whose authority is code: a Safe, a 4337 account, a 7702 account, a frame-transaction account, and every post-quantum account, since a post-quantum account on Ethereum is an address with code. Those can only be checked with `isValidSignature` (ERC-1271) on a chain.

So off-chain verification must learn to read a chain. It is better designed now, while the set of services is small, than retrofitted at the post-quantum transition.

## Decided: the chain is not in the signed message

The publication message (`originPublicKeyPublicationMessage(origin, keySet)`) stays chain-free. The chain is the **verifier's** configuration.

The reasoning, because it is easy to get wrong in the other direction:

- **What a chain ID in a signed message is for.** It stops a signature from being accepted, with a different meaning, by a verifier on another chain. The delegation message has one for exactly that reason: it is verified by a contract that can be deployed at the same address on many chains, it grants authority on one of them, and the contract cannot be configured per chain other than through `block.chainid`. Without the chain ID, a grant meant for one chain's game would be valid at the same game on another chain.
- **The publication is a different kind of statement.** "Account A authorises key set K for app origin O" is about an identity at a service, not about an action on a chain. For an account without code it is true or false identically on every chain, since the key is the same everywhere, so there is nothing to replay into.
- **For a contract account, naming the chain in the message protects nothing.** The danger with a contract account is that the same address can have different owners on different chains (owners diverge after deployment, or someone deploys different code at the address on a chain where it was never deployed). Consider both directions:
  - The service trusts chain X, and the attacker controls the address on chain Y. A proof the attacker makes on Y fails `isValidSignature` on X. The chain ID in the message adds nothing; the verifier's choice of X already stopped it.
  - The service would accept a proof on whatever chain the message names. Then the attacker writes "chain Y" in the message and signs it on Y, where they control the address. The chain ID in the message is exactly what lets them in.
    So the only thing that protects a contract account is the verifier deciding which chain counts, and once the verifier decides, the message has nothing left to say.
- **Safe signatures are chain-bound anyway.** A Safe signs a `SafeMessage` under an EIP-712 domain that includes the chain ID, so the bytes are already tied to one chain without the text naming it.
- **And it keeps EOA proofs untouched.** No new line in the message means every existing publication signature stays valid, and an EOA proof still verifies with nothing but `ecrecover`.

The rule that replaces it: **each app domain has exactly one identity chain**, configured in every verifier of that domain (each service, and each missiv client). Never a user-supplied hint, and never "any of these chains". Changing a domain's identity chain is a migration for its contract accounts (their owners on the new chain may differ), and nothing at all for EOA accounts.

## Design

### One verifier in `delegated-identity`

`delegated-identity` exports `verifyAccount`, and every place that checks an ownership proof calls it, instead of `recoverAccount` followed by a comparison:

```ts
verifyAccount(
  proof: {address: Address; appOrigin: string; keySet: PublicKeySet; ownershipSignature: Hex},
  options?: {chain?: ChainReader; policy?: VerificationPolicy},
): Promise<{ok: true; via: 'ecdsa' | 'contract'} | {ok: false; reason: 'malformed' | 'not-authorized' | 'unavailable'}>
```

- `ChainReader` is two calls, so services can implement it over any client or a bare JSON-RPC fetch, and `delegated-identity` takes no RPC dependency: `getCode(address)` and `call({to, data})`.
- Without `chain`, behaviour is exactly today's: `ecrecover`, compare, done. A service that is not configured for a chain keeps working for EOAs and rejects contract accounts with `not-authorized`.
- `unavailable` is new and distinct: the RPC failed. A service must not answer "forbidden" because its RPC is down.
- `verifyRequest` takes the same options and calls `verifyAccount`.

### The order of checks, and the policy that flips at the post-quantum transition

With a chain configured:

1. `getCode(address)` (cached, see below).
2. **No code**: an EOA. `ecrecover` must yield `address`.
3. **Code**: the account decides, alone. Call `isValidSignature(eip191Digest(message), signature)`; accept only on the exact magic value `0x1626ba7e`. No `ecrecover` fallback.

`VerificationPolicy` is `'ecdsa-accepted'` (now) or `'ecdsa-rejected'` (after the protocol deactivates ECDSA). Under `'ecdsa-rejected'`, step 2 rejects: a proof that only `ecrecover` vouches for is exactly what a quantum attacker can forge, so an account without code has no way left to prove itself and must upgrade. That flip is the verifier half of the post-quantum transition, and it is a configuration change, not a code change.

Why "code decides", and why no fallback to `ecrecover` when the code says no: an account that has moved to code, Safe or post-quantum, has said that its code is its authority. A fallback cannot tell "this account does not implement 1271" from "this account rejects ECDSA signatures on purpose" (both look like a revert or a wrong return), so it would let anyone who holds, or can derive, the old key keep speaking for an account that upgraded precisely to stop them. (Until the protocol deactivates ECDSA, a 7702 account's old key can still re-delegate the account to other code, so the protection is complete only once that key is deactivated; the rule is still the right one, since it is what makes the deactivation effective here the moment it happens.) The cost: a 7702 account whose implementation lacks 1271 cannot publish a key set. The common 7702 implementations do implement it, and any we write or recommend must.

The cost to EOA users is one `getCode` per address per cache period, invisible in practice. Code changes rarely, though 7702 can change it at any time, so the cache period bounds how late an upgrade is noticed.

### Counterfactual accounts (ERC-6492)

A frame-transaction account can be created by the first transaction it sends (a `deploy` frame), and a Safe can exist before deployment. Such an account has no code yet, so step 2 would wrongly treat it as an EOA and step 3 has nothing to call. So the 6492 check runs FIRST, before steps 1 to 3: a signature ending in the 6492 magic suffix is unwrapped and verified as below, whatever `getCode` says. ERC-6492 wraps the signature with the factory call that would deploy it, and the verifier simulates the deployment inside an `eth_call`. Support it in `verifyAccount` from the start, behind the same `ChainReader` (the simulation is one `call`), since it is cheap to add now and awkward to add once the wire format of proofs is in use.

### Caching

`verifyRequest` re-checks the ownership proof on every request, statelessly. With chain reads, that becomes an RPC round trip per request. Services cache:

- `getCode` per address, short TTL (minutes).
- A positive `verifyAccount` result per (identity chain, address, keySetRef), with a TTL. The TTL is the off-chain revocation latency for contract accounts: 1271 answers against CURRENT state, so when a Safe removes the owners who signed, or an account rotates its post-quantum key, the old proof stops verifying within one TTL.

Negative results are not cached beyond a few seconds, so a newly deployed or newly approved account is not locked out.

### "Valid now", not "valid when signed"

missiv clients re-check a sender's stored ownership proof when reading old messages (`missiv/packages/client/src/lib/messages.ts`). For an EOA that is timeless. For a contract account, after the account changes owners or keys, old proofs stop verifying and old messages would show as unverified.

**Decided by the human (2026-12-03, via missiv's `h_uyqIXOKS`): "block-B proof, fallback shows content with weaker marker".** missiv records `verifiedAtBlock` (the latest block a contract proof verified at, at registration and at each re-check) and serves it with the key set. The reader re-runs the 1271 check AT block B (archive RPC): if it passes, the message shows as "authorized at block B, revoked since"; if it cannot be checked or fails, the content still shows, marked "sent by a key this account no longer authorizes". This needs `verifyAccount` to accept `atBlock` and to report the block a contract check ran at, and the `ChainReader` to take a block tag (asked of pq/delegated-identity). Specified in missiv's `work/specs/proposed/chain-aware-account-verification.md`.

The options that were weighed:

- **The reader checks against the account's state at the time of registration** (`eth_call` at a block). Correct, but needs an archive node for anything older than ~128 blocks on most providers.
- **The server attests**: missiv records, at registration, that it verified the proof at block B, and readers of contract-account messages trust that record. Cheap; moves trust to the server for contract accounts only.
- **Old messages from a rotated contract account show as "sent by a previous key of this account"**, which is true and possibly all a reader needs.

The decision combines the first (checked at block B) with the third as the fallback. The third also falls out naturally from rotation (below), which produces exactly this situation for EOAs too.

### Frame transactions, kept in mind

- Frame transactions change how an account authorises **transactions** (`VERIFY` frames). They do not change how it authorises an off-chain **message**: that is still ERC-1271 on the account, so `verifyAccount` covers frame accounts as long as their implementations expose `isValidSignature`. Any account implementation we write or recommend must.
- Post-quantum signatures are kilobytes and their EVM verification is expensive (ZKNOX's ETHFALCON and ETHDILITHIUM are the current reference Solidity verifiers). Inside `eth_call` that costs no gas, but RPC providers cap `eth_call` gas; the `ChainReader` should pass an explicit gas limit large enough for a post-quantum verification, and the services' RPC choice must allow it.
- Ownership signatures must stay opaque bytes of any length in every schema, column and wire format. They already are (missiv: `String0x`, `TEXT`; push-notification-server: `0x${string}`); this is the invariant to protect in review.

## What must stay true (already true today)

1. The publication message names no chain and no account type.
2. Proofs are checked against a **claimed** address, never only recovered. (missiv `/register` carries `action.address`; push-notification-server and `verifyRequest` carry `address`.)
3. Ownership signatures are opaque bytes of any length outside the verifier.
4. One signer and one key set per account at a time.

## Order of work

1. `delegated-identity`: `verifyAccount` with `ChainReader`, policies, 6492, and test vectors including a Safe 1-of-1 and 2-of-3 (deployed on a local chain in the tests). Minor release: additive, default behaviour unchanged.
2. missiv server and client, push-notification-server, trigger service: switch to `verifyAccount`, add the identity-chain RPC config, caching, and the `unavailable` path. Without config they behave as today.
3. jolly-roger: configure the identity chain on `with/messaging` and `with/push-notifications`, then the Safe integration check from the Safe plan.

## Open questions

- Whether the identity chain is a per-domain config value in each service or published by the app (for example in a well-known file at the domain). Config is simpler and is what the services do for everything else today; publishing it avoids N services each having to be told.
- The cache TTLs, which are a security parameter (revocation latency) and should be named as such in each service's docs.
