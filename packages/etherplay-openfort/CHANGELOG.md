# @etherplay/openfort

## 0.5.14

### Patch Changes

- Updated dependencies [0702cf2]
  - @etherplay/connect-core@0.12.0

## 0.5.13

### Patch Changes

- ed38b18: The wallet host refuses an OAuth callback for a sign-in that was not started in the same browser. `buildOAuthCallbackUrl` takes the `state` from the new `startOAuthState`, and a callback is checked with `isOAuthStateKnown`.
- Updated dependencies [ed38b18]
  - @etherplay/connect-core@0.11.0

## 0.5.12

### Patch Changes

- Updated dependencies [08e8cac]
  - @etherplay/connect-core@0.10.1

## 0.5.11

### Patch Changes

- fcdc35d: **Fix: the email sign-in no longer spins forever on a browser with a stale session.** With an expired Openfort session in storage, `@openfort/openfort-js` 1.x throws a TypeError (not a `SessionError`) from `user.get()`, after clearing the session. The provider rethrew it, so the sign-in stopped before the code was sent, the popup kept its spinner and said nothing, and only a second attempt worked. Any failure to read the stored session now means "sign in afresh": the session is cleared and the code is sent. A failure to start the sign-in signs out, so trying again asks for a code; either that or a failure to send the code returns to the email form with the reason in the banner, instead of a spinner or a "code on its way" screen for a code that never left.

  **Fix: the consent page is readable in dark mode.** Its text was dark grey on the near-black page ("<origin> is asking for:" and the permission line); it now uses the dark scheme's colours, as the other screens do. The error banner is opaque, since at 0.9 opacity its white text fell below 4.5:1. A test checks WCAG AA contrast for the text colours the host's components set (placeholders aside), in both schemes, including the opacity of the rule and the nested rules around it.

## 0.5.10

### Patch Changes

- Updated dependencies [3b84e37]
  - @etherplay/connect-core@0.10.0

## 0.5.9

### Patch Changes

- Updated dependencies [52ef6df]
  - @etherplay/wallet-connector@0.3.0
  - @etherplay/connect-core@0.9.1

## 0.5.8

### Patch Changes

- 83e689c: **Hosted sign-in no longer logs the account's secrets to the console.** `generateKey` logged the signature every key of the account is derived from, and called `exportPrivateKey()` and logged the embedded wallet's private key too, which also rebuilt that key outside Openfort's iframe. It now asks for the one signature it needs and logs nothing. The email OTP step no longer logs Openfort's login response, which carried the session token and the user's profile. Present since the first release: an account whose browser console output was captured anywhere (error reporting, an extension, a shared screen) should be treated as exposed and replaced, since what leaked is its root, not a rotatable key.
- Updated dependencies [5b7c2b3]
  - @etherplay/connect-core@0.9.0

## 0.5.7

### Patch Changes

- Updated dependencies [ef4f4fa]
  - @etherplay/connect-core@0.8.0

## 0.5.6

### Patch Changes

- @etherplay/connect-core@0.7.6

## 0.5.5

### Patch Changes

- Updated dependencies [da755de]
  - @etherplay/connect-core@0.7.5

## 0.5.4

### Patch Changes

- b2cd9ab: **`UnderlyingEthereumProvider` is a plain `CurriedRPC<Methods>` again**, on remote-procedure-call `^0.2.0`, whose request typing is eip-1193 0.7's, so it still fits `EIP1193CoreProvider` and `EIP1193WalletProvider` slots (the type test in `@etherplay/connect` pins it). The `EIP1193WalletProvider &` half added in wallet-connector-ethereum 0.3.0 / connect 0.16.0 is gone, and so is its cast.

  The `endpoint` of `createProvider` and the connector's `createAlwaysOnProvider` now takes a URL or any object with an async `request` (remote-procedure-call's `RequestEndpoint`), so any EIP-1193 provider works there whatever method table it is typed with.

  A minor because remote-procedure-call 0.2 removed the untyped `request({method: string, ...})` catch-all overload from `CurriedRPC`: a call to a method outside `Methods` through `connection.provider.request` now needs an extended table, eip-1193's `EIP1193GenericRequestProvider`, or the curried `provider.callUnknown<{params; result}>('method')(params)`, which resolves with a `Result` (`success` / `error`) instead of throwing. Every published package now ships a LICENSE file (MIT, as declared), which is why the other packages get a patch release.

- Updated dependencies [b2cd9ab]
  - @etherplay/connect-core@0.7.4
  - @etherplay/wallet-connector@0.2.1

## 0.5.3

### Patch Changes

- Updated dependencies [233304b]
  - @etherplay/wallet-connector@0.2.0
  - @etherplay/connect-core@0.7.3

## 0.5.2

### Patch Changes

- Updated dependencies [6acb51a]
- Updated dependencies [a9f3ff2]
  - @etherplay/wallet-connector@0.1.0
  - @etherplay/connect-core@0.7.2

## 0.5.1

### Patch Changes

- @etherplay/connect-core@0.7.1

## 0.5.0

### Minor Changes

- 66402f0: Drop the `svelte` peer dependency in favour of `sveltore`.

  Both packages used Svelte only for `svelte/store`, which forced every consumer into a `svelte` peer-dependency negotiation for a library they may not otherwise use. They now depend on [`sveltore`](https://www.npmjs.com/package/sveltore), a standalone dependency-free port of Svelte's store implementation.

  Nothing changes for Svelte consumers: the returned stores still satisfy the [Svelte store contract](https://svelte.dev/docs/svelte/stores#Store-contract), so `$store` auto-subscription and `svelte/store`'s own `get` / `derived` / `fromStore` keep working on them unchanged. This is verified by the demo app and the web app, which both still type-check against the real Svelte with zero errors.

  A Svelte app that would rather have a single store implementation in its bundle can alias the package away in one line, which is safe because sveltore's API is a strict subset of `svelte/store` with identical signatures:

  ```js
  // vite.config.js
  export default {
  	resolve: {
  		alias: {sveltore: 'svelte/store'},
  	},
  };
  ```

  `@etherplay/openfort` also moves from `sveltore@^0.0.2` to `^1.0.0`. It already used sveltore, but on a range that could not deduplicate with the one `@etherplay/connect` now uses, so a consumer installing both would have resolved two separate copies.

## 0.4.0

### Minor Changes

- 83b841a: Mnemonic sign-in becomes a provider of its own, and leaves the Openfort one.

  **BREAKING for `@etherplay/openfort`, and it breaks at RUNTIME rather than at type-check.** The
  `AuthProvider` shape is unchanged, so a third party calling `connect({type: 'mnemonic', ...})` on
  this provider still compiles and now throws, with a message naming `createLocalProvider` as the
  replacement and the routing decision that goes with it. `minor` is the right bump because the
  version is `0.x`, where `^0.3.1` does not admit `0.4.0`: nobody receives this by upgrading in
  place. The host in this repo moves in lockstep.

  `createLocalProvider` (in `@etherplay/connect-core`) derives an account from a mnemonic in the
  browser: no publishable key, no vendor SDK, no network. It is a MOVE, not a copy:
  `@etherplay/openfort` no longer implements the mnemonic mechanism and throws a message naming where
  it went, so a vendor SDK is no longer constructed on a path that never called it.

  Two provider-agnostic rules move into `connect-core` with it, where they are one implementation
  under test rather than one per host or per provider:

  - `originApprovalRequired`, the gate deciding what must be settled before a result may be handed to
    the opener. Both providers call it directly.
  - `describeOriginMismatch`, which compares the origin a result will be DELIVERED to against the
    origin the opener is really at, and describes the difference. That mismatch is the one failure in
    this system with no error anywhere: the sign-in completes in the popup and the browser silently
    drops the result.

  The host picks the provider by MECHANISM. `?provider=` therefore narrows in meaning to "which
  HOSTED provider for email and OAuth"; `@etherplay/connect` still forwards it from
  `VITE_AUTH_PROVIDER` on every popup URL, unchanged, and it is never required for a mnemonic
  sign-in.

### Patch Changes

- Updated dependencies [83b841a]
  - @etherplay/connect-core@0.7.0

## 0.3.1

### Patch Changes

- Updated dependencies [c069f70]
  - @etherplay/connect-core@0.6.0

## 0.3.0

### Minor Changes

- f1b1f0f: Refuse cross-origin account requests by default, and let a signing origin opt in.

  A page passing `signingOrigin` asks for the account of an origin that is not itself, which is the whole of that account's authority there. That was answered by one prompt naming two domains, and a prompt is the wrong instrument: nothing on that screen tells the person whether the two sites belong together, so the click carries no information. The wallet host now decides it, and the decision defaults to no.

  The reason default-deny is affordable now is delegation, which authorizes MANY delegates at a contract. A third-party site can bring its own origin signer and have the user register it onchain, which costs a transaction and in exchange gives that site authority that is bounded to the contract, separately revocable, and not a copy of somebody else's signer. Refusing is therefore no longer refusing the use case.

  A signing origin that wants to be requested says so in the host's `CROSS_ORIGIN_ALLOWLIST`, either by naming requesters or with `'*'`. Consent makes the request ASKABLE, not granted: the human is still asked, and under `'*'` (or the loopback allowance below) they are asked twice, because nobody vouched for the site in particular. A blocked request never derives, signs or delivers anything.

  Blocking is reported as `{type: 'cross-origin-blocked', windowOrigin, signingOrigin}` rather than as a cancellation, and the popup's refusals now reach the app instead of being swallowed on the way back to `Idle`. An app cannot offer the right remedy without that distinction: closing a popup is retried, a block is a misconfigured `signingOrigin` or a prompt to register a delegate onchain. Closing the popup stays silent, as before, and where a failed attempt comes to rest is unchanged; only the reason travels with it, so `ensureConnected` rejects with what happened instead of "Connection cancelled".

  `OriginApprovalRequest.requestingAccess` is gone. It was the same two origins compared a second time, by a second rule, for a question `resolveAccess` is the only one allowed to answer.

  Auto-signing follows the same rule. A pair may be minted with nobody in the loop cross-origin only when BOTH origins list it and the consent named the requester, since once access is granted the requester holds exactly the signer the signing origin holds, so the credential is one that origin's own flow would have minted. Under a wildcard the host knows nothing about who is asking, so nothing is auto-signed.

  Local development pages (`http://localhost:*`, `127.0.0.1`, `[::1]`) can be admitted as requesters, but only by a development build of the host, or explicitly via `VITE_ALLOW_LOOPBACK_CROSS_ORIGIN`. A remote site cannot claim a loopback origin, so what the allowance admits is untrusted code the user runs locally, asking for their real account behind a prompt that reads harmless. The match parses the origin rather than looking for a substring, because `https://localhost.evil.example` is a domain anyone can register.

  PUBLISH BEFORE DEPLOYING THE HOST. An app on an older `@etherplay/connect` talking to an updated host is told it was blocked and drops the reason on the way back to `Idle`, so the user sees "Connection cancelled" and is invited to retry something that cannot succeed. Ship the packages first, or accept that older clients read a block as a cancellation.

  BREAKING for apps that pass a `signingOrigin` differing from their own origin: they now need an entry at the wallet host, or should drop the option and sign for themselves. This is a rule about what the HOST hands over, so it covers hosted accounts. In the wallet-only shape the page asks the user's own wallet to sign the origin message with no host in the loop, and the wallet's own dialog remains the only gate.

### Patch Changes

- a9bab21: Carry the declared permissions through the OAuth round trip.

  Signing in with Google is a full page load: the popup navigates away and comes back as a NEW document that remembers nothing, so everything it needs has to be in the callback URL. `permissions` was not, so the returning popup parsed no request at all. It asked for nothing, granted nothing and reported nothing, and the app received an account with no credentials AND no outcomes explaining them, which is precisely the "nobody asked" versus "you declined" ambiguity the per-entry outcomes exist to remove.

  It failed only on OAuth. The same app asking for the same delegation by email worked, which is why this survived: the feature looked implemented, and one mechanism silently dropped it.

  The shape that allowed it is fixed too. The callback URL was assembled by hand-concatenating one string fragment per parameter, so adding a parameter to the popup URL and forgetting it here produced no error anywhere. It is now `buildOAuthCallbackUrl` in `@etherplay/connect-core`, with `CARRIED_THROUGH_OAUTH` naming what survives in one place, and tests covering it. It lives in core rather than in the Openfort provider because what it encodes is the popup URL contract, written by `@etherplay/connect` and read by the host, not anything about Openfort.

  Values are encoded rather than interpolated. Origins, a JSON permissions document and a public key were being concatenated raw, and a value containing `&` or `#` stops being one parameter and becomes several.

- Updated dependencies [f1b1f0f]
- Updated dependencies [a9bab21]
  - @etherplay/connect-core@0.5.0

## 0.2.1

### Patch Changes

- Updated dependencies [d03ae39]
  - @etherplay/connect-core@0.4.0

## 0.2.0

### Minor Changes

- f3acc8c: Ask for onchain authority at connect time, per (chainId, contract), and answer every request.

  `originDelegationMessage` is gone from `connect-core`. The message is consensus between three implementations, so it now lives in `@etherplay/delegation` next to the Solidity that verifies it and the vectors pinning the two together; `delegationMessage`, `delegationDigest` and `DELEGATION_ABI` are re-exported from both packages so an app has one import.

  **The signed bytes changed with it**, which is the point rather than a side effect. The old message named no chain and no contract, so the signature pre-generated at sign-in was a standing credential usable at any contract adopting the library, on any chain, by anyone the app handed it to. The new one names both, plus a deadline, and the contract reads the first two from `address(this)` and `block.chainid` so neither can be supplied by a caller. Any signature made by an earlier version is worthless against the new contract, and cannot be migrated: it is bound to bytes that no longer mean anything. Discard stored ones and sign in again.

  `savedDelegationSignature` (one field, one credential, unbounded) becomes `savedDelegations` (a list, one entry per contract, each carrying `chainId`, `contract`, `delegate`, `deadline` and `signature`). A list because authority is per contract: there is no such thing as "the" delegation. Every field on a record is also inside the signature, so the record is a cache of the bytes rather than metadata beside them, which is why a signature failure must invalidate the record and request a fresh one instead of being reported as a contract error.

  Apps declare what they want:

  ```ts
  createConnection({
  	permissions: [{type: 'delegation', chainId: 31337, contract: '0xe7f1...0512', required: false}],
  	// ...
  });
  ```

  `requireOriginApproval` grows from one boolean gate into that list of typed requests, and the account comes back with a `permissions` outcome for each: `{granted: true, deadline}` or `{granted: false, reason: 'denied' | 'unsupported'}`. **A denial is reported, not merely reflected in an absent credential**, because an app cannot otherwise tell "you declined" from "nobody asked", and those call for different remedies. A denied `required` entry fails sign-in and says which one; a denied optional one lets sign-in proceed with that credential missing.

  A permission type the host does not understand is denied and shown as "something this wallet does not understand", never dropped. Silently dropping one is how an old host and a new app end up disagreeing about what was granted, with the app believing it holds something nobody has.

  Enforcement is unchanged in shape and extended per entry: the host **withholds the result** rather than asking the app to behave. An entry that was not granted produces no signature at all, and the whole result is withheld until every entry has an answer. Consent moving to connect time is the weakest moment there is, and it is accepted for one reason: a clicked-through consent to a bounded grant beats no consent at all to an unbounded one. The bound does the work, and it lands in the contract, where it cannot be clicked through.

  The wallet host gains an origin to (chainId, contract) allowlist, hardcoded at build time, whose pairs are signed with no prompt and a real deadline (~3 months). It ships empty. Auto-signing creates no authority: an origin on that list can already derive the account's session key silently, so a delegation bounded to that origin's own contract adds nothing an attacker who compromised it did not already have, minus one click-through. The prompt is kept for the case that carries information, an origin asking for a contract that is not its own. What the list cannot do is revoke, which is why those credentials are dated.

  `@etherplay/openfort` gains the request list and now raises the approval gate on all three sign-in paths. Two of them previously passed `requireOriginApproval: false` outright, so signing in by email or OAuth skipped an approval that signing in by mnemonic required.

  `originKeyMessage` and `originPublicKeyPublicationMessage` are untouched. The session signer is `keccak(sign(originKeyMessage(origin)))`, so changing that string would re-derive every account onto a different signer.

### Patch Changes

- Updated dependencies [f3acc8c]
  - @etherplay/connect-core@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies [57e3773]
  - @etherplay/connect-core@0.2.0

## 0.1.0

### Minor Changes

- ccb8bdc: Add the Same-Origin Callback Bridge (domain-redirect fallback) for the OAuth-redirection flow.

  When a popup-based OAuth login severs the `window.opener` relationship (due to COOP headers or cross-scheme redirects), the popup can no longer reach the parent via `postMessage` or a same-origin `BroadcastChannel`. This adds a robust, 100% client-side fallback: the popup redirects one final time to a static bridge page (`_etherplay_accounts.html`) served on the parent's own origin, which delivers the result via `window.opener.postMessage` (often re-established once same-origin) or `BroadcastChannel`.

  - `@etherplay/connect-core`: new zero-dependency Web Crypto helpers (ECDH P-256 + AES-GCM) used to encrypt the credential exchange that transits the URL hash fragment.
  - `@etherplay/connect`: new opt-in `domainRedirectBridge` config flag on `createConnection`. When enabled, the SDK generates an ephemeral ECDH keypair, threads its public key through the redirect chain, and decrypts the result on either transport (window `message` or `BroadcastChannel`). Delivery is opportunistic: the direct opener path is used when the link survives, the encrypted bridge only as a fallback.
  - `@etherplay/openfort`: the `domain-redirect-public-key` param is now carried through the Openfort `redirectTo` URL so it survives the full-page OAuth round-trip.

  Integrators opting in must host `_etherplay_accounts.html` at `/_etherplay_accounts.html` on their app's origin. When the bridge is disabled (the default), behavior is unchanged.

### Patch Changes

- Updated dependencies [ccb8bdc]
  - @etherplay/connect-core@0.1.0
