# @etherplay/connect

## 0.26.0

### Minor Changes

- 0702cf2: Packaged apps can run hosted sign-ins in the user's own browser: `createConnection({systemBrowser})`. The wallet host sends every answer, refusals and cancellations included, back encrypted through `_etherplay_accounts.html`, which must be updated in apps that use it. While the app waits, `PopupLaunched` has the page's address as `signInUrl`, for a "copy the link" button. An answer that arrives after the app was restarted still signs in.

### Patch Changes

- Updated dependencies [0702cf2]
  - @etherplay/connect-core@0.12.0

## 0.25.2

### Patch Changes

- Updated dependencies [ed38b18]
  - @etherplay/connect-core@0.11.0

## 0.25.1

### Patch Changes

- Updated dependencies [08e8cac]
  - @etherplay/connect-core@0.10.1

## 0.25.0

### Minor Changes

- 4e415bb: New `createConnection` option `rememberSignedInAccounts` (`SignedIn` targets, default `false`). When on, the connection remembers, in memory only, the wallet accounts it signed in during this tab's life (including one restored from storage on load), keyed by address, wallet and signing origin. Reaching `WalletConnected` for a remembered account, while the wallet offers it, goes straight on to `SignedIn` with that account: no signature, and no stop for the app's confirm step, whatever `requestSignatureAutomaticallyIfPossible` and `requireUserConfirmationBeforeSignatureRequest` say. The wallet moving to a remembered account is followed, as `useCurrentAccount` would, and lands signed in. Kept across a `cancel()` and an account switch, forgotten for the disconnected account on `disconnect()`, never written to storage by the memory itself: a restored account is stored only when that sign-in chose so, or, with no choice made, when its original sign-in was. The `doNotStoreLocally` persistence is unchanged.

## 0.24.1

### Patch Changes

- 5b38703: `switchWalletChain` now asks the wallet which chain it is on after a switch or add it accepted, and records it as `chainChanged` would. A wallet that accepted the switch without announcing it (a MetaMask whose in-page session failed to restore) used to leave `wallet.invalidChainId` true for good, so a "switch network" prompt stayed up and every later switch only flickered. A `chainChanged` that arrives while that read is out still wins.

## 0.24.0

### Minor Changes

- 674a3a5: `requestSignature(options?)`: `options.doNotStoreLocally` decides, for that sign-in, whether the origin account is stored. Without it the choice of the `connect()` or `ensureConnected()` that reached `WalletConnected` stands, as before; after an auto-connect on load no call had made one, so a confirm screen asking "do not ask again on this device" could not honour the answer. `ensureConnected('SignedIn', ..., {requestSignatureRightAway: true, doNotStoreLocally})` from `WalletConnected` now applies its own `doNotStoreLocally` to the signature it asks for, as it does through a connect.

## 0.23.1

### Patch Changes

- d5b3334: A hosted sign-in no longer prints the account to the console. The popup's message handler logged the whole `MessageEvent` it received from the wallet host, on every hosted sign-in, and that event carries the signed-in account: the origin signer's private key, the key set's private keys and, since 0.23.0, the data secret. Anything that reads a console could read them (browser extensions, error reporters that capture console output, a shared screen). The log is removed, and `test/popup-logs-no-secrets.test.ts` pins that no console method shows any of those secrets during a popup sign-in.

## 0.23.0

### Minor Changes

- 3b84e37: `account.dataSecret`: the root an app derives the keys of the account's data from (a synced store, an encrypted backup), for instance passed as the `privateKey` of a synqable store using `@synqable/waxdb`. 32 secret bytes as `0x`-prefixed hex, derived from the origin entropy beside the signer and the key set (`deriveOriginKeys` in `@etherplay/connect-core`), the same on every device and on both sign-in paths: a hosted account's mnemonic imported into a wallet signs in to the same one (pinned by `test/mnemonic-import-portability.test.ts`). It is a root, not a key: derive one key per purpose from it under labels of your own (HKDF-SHA256) and never sign or encrypt with it directly. Use it instead of `signer.privateKey` or a `keySet` key as that root. `deriveDataSecret` and `ORIGIN_DATA_SECRET_LABEL` are re-exported.

  BREAKING: every account connected before this version signs in once more. The origin entropy is not stored, so a stored account cannot have the secret added: one without a `dataSecret` (or with a malformed one, or one equal to another of the account's private keys) is dropped on load and the connection rests on `Idle`; a wallet account signs `originKeyMessage` once more, a hosted account goes through sign-in again. An account returned by a wallet host that is not redeployed fails sign-in with `the wallet host is out of date` (`'wallet-host-out-of-date'`).

  Deploy order: redeploy the wallet host first, then upgrade the apps. The signer and the key set do not change, so an app still on the previous version keeps working against the redeployed host.

  The data secret follows the origin entropy, so it will change whenever the signer and the key set do (a later `keyVersion`, another operator of a Safe, a post-quantum root), and an app's data then has to be moved to the keys derived from the new one. Nothing changes it today.

### Patch Changes

- Updated dependencies [3b84e37]
  - @etherplay/connect-core@0.10.0

## 0.22.0

### Minor Changes

- 52ef6df: `switchWalletChain` works around MetaMask #47773 (https://github.com/MetaMask/metamask-extension/issues/47773, a regression since MetaMask 13.55.0): a network a connected site adds with `wallet_addEthereumChain` gets no accounts in the site's permission for it, so every transaction and signature there was refused at once with 4100 and no prompt, while `eth_accounts` and `wallet_getPermissions` still listed the account. A dev chain with a fresh id is such a network on every fresh start.

  After a successful add, and only for a wallet that announced itself as MetaMask over EIP-6963 (rdns `io.metamask` or `io.metamask.flask`; a bare `window.ethereum` is never probed, since many wallets set `isMetaMask`), the connection asks the wallet WITHOUT a prompt whether its account is refused on the new chain (a transaction that cannot be sent, whose answer is 4100 or "invalid address"), and only then asks the user to connect again (`wallet_requestPermissions` for `eth_accounts`, MetaMask's connect screen). Once MetaMask is fixed the check finds the account and nothing is asked. Other wallets are never probed.

  - `@etherplay/connect`: `wallet.switchingChain` has a new value, `'grantingAccounts'`, published while that connect screen is up; word it as "allow this site to use your account on this network". Keep a `default` branch if you switch on it. It is published after the switch, when `invalidChainId` is already `false`, so render it on its own. A refusal is a refusal like the add's and the switch's: no error, the chain stays added, and sends there keep failing with 4100; the user then has to disconnect the site in MetaMask and connect again (the README's "MetaMask #47773" section). A failure is reported as `Could not get your account on chain ... after adding it`.
  - `@etherplay/wallet-connector`: `WalletProvider` has two OPTIONAL methods for it, `accountRefusedOnCurrentChain(account)` and `requestAccountsPermission()`. A provider without them is never asked.
  - `@etherplay/wallet-connector-ethereum`: `EthereumWalletProvider` implements both.

  The workaround is to be removed once MetaMask ships a fix; `tests/metamask-e2e` (new: the library's wallet flows against a real MetaMask driven by dappwright, and an anvil node) says when it is no longer needed.

### Patch Changes

- Updated dependencies [52ef6df]
  - @etherplay/wallet-connector@0.3.0
  - @etherplay/wallet-connector-ethereum@0.5.0
  - @etherplay/connect-core@0.9.1

## 0.21.0

### Minor Changes

- 5b7c2b3: BREAKING: `account.keySet` is derived from the origin entropy (`deriveOriginKeys` in `@etherplay/connect-core`), no longer from `signer.privateKey`; the signer is unchanged. The wallet path and the wallet host share that one derivation, so a hosted account's mnemonic imported into a wallet signs in to the same signer and key set (pinned by `test/mnemonic-import-portability.test.ts`). An account whose key set is the 0.19/0.20 one (equal to `deriveKeySet(signer.privateKey)`) is outdated, like an account with no key set: a stored one is dropped on load and signs in again, and one returned by a wallet host that is not redeployed fails sign-in with `the wallet host is out of date` (`'wallet-host-out-of-date'`). Otherwise this device would keep publishing a different key set from every device that signs in afresh, while the services hold one key set per account.

  Deploy order: redeploy the wallet host and upgrade every app on connect 0.19/0.20 that uses that host TOGETHER. An app left on 0.19/0.20 accepts the redeployed host's accounts (their signature verifies) while its own wallet path still derives the old key set, so a hosted user who imports the mnemonic into a wallet would get the same signer but a different key set in that app.

  Direct messages encrypted to an account's 0.19/0.20 key set stay readable: the signer is unchanged, so that key set is still `deriveKeySet(signer.privateKey)`, which an app can derive from the signed-in account to decrypt old messages.

### Patch Changes

- Updated dependencies [5b7c2b3]
  - @etherplay/connect-core@0.9.0

## 0.20.0

### Minor Changes

- 2bbb07a: A wallet that does not answer in time now says so. The 5 s timeout on a wallet's `eth_chainId` and `eth_accounts` rejects with a new exported `WalletTimeoutError` (`name: 'TimeoutError'`, with `timeoutMs` and the `request` that timed out; its message is still `Promise timed out after 5000ms`), and a connection failure caused by it carries the new reason `wallet-unresponsive` instead of `failed` (a connect attempt's message becomes `The wallet did not answer in time.` instead of `failed to connect to wallet`; the timeout's own text stays on `cause`). An app can now tell "the wallet is busy, locked or waiting for the user, try again" from every other failure without matching words. The timeout itself is unchanged.

  A minor, because `ConnectionFailureReason` gains a member: an exhaustive `switch` without a `default` stops compiling until it handles `wallet-unresponsive`.

## 0.19.0

### Minor Changes

- ef4f4fa: BREAKING: the account carries a key set and the publication signature names it. `account.keySet` (`delegated-identity`'s `KeySet`: an Ed25519 signing key and an X25519 encryption key derived from `signer.privateKey`) is on every signed-in account, and `getSignatureForPublicKeyPublication()` signs, keeps and returns a signature over `originPublicKeyPublicationMessage(origin, keySet)`. Every account connected before signs in once more: on load a stored account is kept only if it has a key set and its saved publication signature verifies for it (`recoverAccount({appOrigin, keySet, ownershipSignature})` is the account), or it is a wallet account with a key set and no signature yet; any other is removed from storage and the connection rests on `Idle`. The check is asynchronous, so a stored hosted session lands on `SignedIn` a moment after construction (an `ensureConnected()` made meanwhile waits for it). An account from an out-of-date wallet host (no key set, or a signature that does not verify) fails sign-in with `the wallet host is out of date` (`error.cause.type` `'wallet-host-out-of-date'`, reason `'failed'`) rather than being stored; deploy the wallet host first. Re-exports `deriveKeySet` and the `KeySet` type.

### Patch Changes

- Updated dependencies [ef4f4fa]
  - @etherplay/connect-core@0.8.0

## 0.18.1

### Patch Changes

- @etherplay/connect-core@0.7.6

## 0.18.0

### Minor Changes

- 64aedce: **A wallet is asked for the public-key publication signature at most once per account and origin key.** `getSignatureForPublicKeyPublication()` used to ask a wallet account's wallet on every call, while a hosted account answered from `savedPublicKeyPublicationSignature`. Several services verify the same bytes (push-notification-server's `/register`, etherfold's trigger `/subscriptions` renewed on every page load, missiv's `register`), so a wallet user was prompted once per service per reload. Now the first wallet answer is kept on the account as `savedPublicKeyPublicationSignature`, in the store (subscribers see the update, so `$connection.account.savedPublicKeyPublicationSignature` shows it) and in the persisted account, and later calls and later page loads return it with no prompt. Calls made while the wallet is being asked share that one prompt instead of opening a second. A refusal keeps nothing.

  The kept value is bound to `(origin, publicKey, address)`: only a signature that recovers to `account.address` over the message for this origin and key is kept (`delegated-identity`'s `recoverAccount`, the check the services run, now a direct dependency), and a kept one is checked again before it is returned. So it is never returned for another origin, key or account, a new origin key or another account starts empty, and a value that does not recover (left by an older persisted shape, say) is ignored and replaced; a restored wallet account does not even show it in the store. A wallet answer that does not recover, such as an ERC-1271 smart-contract wallet's, is returned as before and not kept, so such a wallet is still asked each time. An account signed in with `doNotStoreLocally` stays unstored. Nothing changes for hosted accounts, and no type changes.

  An app that kept its own cache of this signature to avoid the repeated prompt can drop it and call `connection.getSignatureForPublicKeyPublication()` instead.

## 0.17.3

### Patch Changes

- 9039b46: A call that asks for nothing new no longer throws away the stored session being restored. Since 0.17.1, the auto-connect at construction drops its result if anything moved the flow while it waited on a slow wallet, and a `connect` or `ensureConnected` made in that window counted as moving it. That is right for an attempt that names something else, and wrong for one that names nothing the restore is not already doing: every action that calls `ensureConnected()` while the page is still loading superseded the restore of a perfectly good stored account and asked the user to sign in again (the account picker, and with `requestSignatureAutomaticallyIfPossible` a fresh signature). Measured downstream as an e2e that signs in, reloads and clicks at once, which passed on 0.17.0 and timed out on 0.17.1.

  Such a call now JOINS the restore: it waits for it to settle (at most the restore's own wallet timeouts, so it never hangs) and carries on from wherever it landed. `ensureConnected()`, `ensureConnected(step)` and `ensureConnected(step, mechanism)` join when the mechanism is absent, or a wallet mechanism naming the restore's wallet (by name or uuid) and, if it names an address, the restored account. Landed `SignedIn` as the stored account, the call resolves at once, with no attempt started and so no signature requested; landed short of the step, it drives on from there; if the restore failed or was overtaken, it does what it does from the state it finds. `connect()` with no argument (or a wallet mechanism naming nothing different) joins too. If the restore failed, it runs as asked; if it was overtaken, something started after the call and wins; if it landed, the connect finishes only what the restore left short: nothing after `SignedIn`, the signature after `WalletConnected` (under the same condition a connect asks for it), and the connection itself after a `WalletChosen` restore, which asked the wallet for no accounts.

  What still wins over the restore, exactly as 0.17.1 made it: `connect` or `ensureConnected` naming another wallet, another account (`{type: 'wallet', address}`, `connectToAddress`) or a hosted mechanism, `selectWallet`, and `disconnect`. A stored account A is still never restored over an explicit switch to and sign-in as B.

## 0.17.2

### Patch Changes

- da755de: `originPublicKeyPublicationMessage` now comes from `delegated-identity` (`^0.1.1`), which holds the ownership proof that other services verify, so one copy of that message exists instead of two that could drift. `@etherplay/connect-core` re-exports it, and `@etherplay/connect` re-exports it from there, so every existing import keeps working. The text is unchanged, byte for byte, and is pinned in connect-core's tests. `delegated-identity` depends only on `@noble/hashes` and `@noble/secp256k1`, which connect-core already depended on. No API change.
- Updated dependencies [da755de]
  - @etherplay/connect-core@0.7.5

## 0.17.1

### Patch Changes

- 387bde5: With `useCurrentAccount`, following the wallet to another account no longer fails when the user moves again before the follow has read the wallet's accounts. The follow demanded the address it started for, so switching to B and straight back to A ended with no account and no wallet while the wallet sat on A. It now treats that address as a preference and connects to whatever the wallet offers by then. An explicit `connectToAddress` still demands its address.
- 77afb17: A slow attempt no longer lands over something newer. The auto-connect at construction (restoring the stored account for `targetStep: 'SignedIn'`, the last wallet for `'WalletConnected'`, the chosen wallet for `'WalletChosen'`), an explicit `connect` to a wallet, `selectWallet` and `requestSignature` each publish only after the wallet answers, and they used to publish over whatever had happened while they waited. With a wallet slow to answer `eth_chainId`/`eth_accounts` and holding several accounts, a stored account A could be restored over a fresh sign-in as B, after which `useCurrentAccount` followed the wallet back to B without a signature and left the app with no signer. A late failure of the same attempt rested the flow at `Idle` and tore the newer session's wallet down, a signature A gave could sign B in with a key derived from A's signature (and save it), and a slow `selectWallet` could drop a connected wallet back to `WalletChosen`. Each now notes how far the flow had moved when it started and, after every await and on its failure path, drops its result if anything moved the flow since: a newer `connect` or `selectWallet` starting, a different step, account or mechanism, or `loading` ending (a `disconnect`). The newer attempt always wins.

  Three more answers that arrive late are now dropped instead of being applied to whatever the connection has become. `unlock()`: a refused prompt answered after a `disconnect` no longer republishes the old wallet onto `Idle`, and an unlock answered after switching wallets no longer judges the new wallet by the old one's accounts. The lock poll: a locked answer from the previous wallet no longer marks a newly connected wallet `locked` for good. The sign-in popup: a popup that completes after the app connected a wallet no longer signs its account in over that wallet (tearing the wallet down and saving the hosted account), matching what its failure path already did.

  Visible consequence: an app that calls `connect` or `ensureConnected` before a slow auto-connect has restored the stored session now gets the attempt it asked for, rather than having it overwritten by the restore. With `requestSignatureAutomaticallyIfPossible`, that attempt asks for a fresh signature.

## 0.17.0

### Minor Changes

- b2cd9ab: **`UnderlyingEthereumProvider` is a plain `CurriedRPC<Methods>` again**, on remote-procedure-call `^0.2.0`, whose request typing is eip-1193 0.7's, so it still fits `EIP1193CoreProvider` and `EIP1193WalletProvider` slots (the type test in `@etherplay/connect` pins it). The `EIP1193WalletProvider &` half added in wallet-connector-ethereum 0.3.0 / connect 0.16.0 is gone, and so is its cast.

  The `endpoint` of `createProvider` and the connector's `createAlwaysOnProvider` now takes a URL or any object with an async `request` (remote-procedure-call's `RequestEndpoint`), so any EIP-1193 provider works there whatever method table it is typed with.

  A minor because remote-procedure-call 0.2 removed the untyped `request({method: string, ...})` catch-all overload from `CurriedRPC`: a call to a method outside `Methods` through `connection.provider.request` now needs an extended table, eip-1193's `EIP1193GenericRequestProvider`, or the curried `provider.callUnknown<{params; result}>('method')(params)`, which resolves with a `Result` (`success` / `error`) instead of throwing. Every published package now ships a LICENSE file (MIT, as declared), which is why the other packages get a patch release.

### Patch Changes

- Updated dependencies [b2cd9ab]
  - @etherplay/wallet-connector-ethereum@0.4.0
  - @etherplay/connect-core@0.7.4
  - @etherplay/wallet-connector@0.2.1

## 0.16.1

### Patch Changes

- 8c3972d: **`eth_signTypedData` is read as `[address, typedData]` again, not as the legacy V1 order.** 0.2.0 started reading the account of a pending `eth_signTypedData` request from its second parameter, following eip-1193 0.7's V1 typing. V1 is not what callers send, so with the usual `[address, typedData]` the announced request lost its account. This restores the 0.1.x behaviour. The legacy V1 shape is not supported.
- Updated dependencies [8c3972d]
  - @etherplay/wallet-connector-ethereum@0.3.1

## 0.16.0

### Minor Changes

- 0f80679: **`connection.provider` fits eip-1193 0.7 provider slots** (with the default provider type). `UnderlyingEthereumProvider`, the provider a connection and its wallets hand out, was remote-procedure-call's `CurriedRPC<Methods>` alone. remote-procedure-call types `request` without distributing a method whose table entry is a union (`eth_getBlockByNumber` with `false` or `true`, for example), which eip-1193 0.7 does, so that type was not assignable to any eip-1193 0.7 provider type: passing `connection.provider` to `@etherkit/tx-observer`'s `createTransactionObserver({provider})`, or to any other slot typed `EIP1193CoreProvider`, failed to compile. It is now `EIP1193WalletProvider & CurriedRPC<Methods>`, so it fits `EIP1193CoreProvider` and `EIP1193WalletProvider` slots (a type test pins that), and `request` resolves with eip-1193 0.7's result types first (for example `eth_getBlockByNumber` with `false` gives a block without transactions), while `call` and the other curried helpers are unchanged.

  A minor because the type is narrower where an app supplies one: a `WalletHandle` or `walletConnector` typed with a bare `CurriedRPC<Methods>` now needs the `UnderlyingEthereumProvider` type: build it with `new EthereumWalletProvider(windowProvider).underlyingProvider`, or, for an existing remote-procedure-call client you know answers like a wallet, assert it with `client as UnderlyingEthereumProvider`. The `endpoint` of `createProvider` still takes a URL or a bare `CurriedRPC<Methods>`. No runtime change.

### Patch Changes

- Updated dependencies [0f80679]
  - @etherplay/wallet-connector-ethereum@0.3.0

## 0.15.0

### Minor Changes

- 4260f8d: **eip-1193 0.7, declared as a dependency.** `@etherplay/wallet-connector-ethereum` publishes types that import `eip-1193` (`EIP1193WindowWalletProvider`, `EIP1193ChainId`, `Methods`), but listed it only as a devDependency, so an app type-checked them against whichever eip-1193 its package manager happened to hoist, and broke as soon as something else (webevm 0.9, through `@eip-1193/over-port`) brought 0.7 in. It now depends on `eip-1193` `^0.7.3` directly. Apps can drop the `packageExtensions` entry they added for it.

  The types move to the eip-1193 0.7 model, which is why this is a minor:

  - `UnderlyingEthereumProvider` (re-exported by `@etherplay/connect`, and the default wallet provider type of `createConnection`) is still `CurriedRPC<Methods>`, but `Methods` is now eip-1193 0.7's browser-wallet surface. Request and result types follow 0.7. What a consumer is most likely to hit: `eth_signTypedData` (v1) is typed `[typedData, address]`, the reverse of what 0.6 said; `wallet_switchEthereumChain` and `wallet_addEthereumChain` resolve with `null`; `net_version` returns a decimal `string`; and the node-only and pre-merge methods (`eth_getProof`, `eth_syncing`, `eth_coinbase`, `net_listening`, `net_peerCount`, `eth_protocolVersion`, `eth_mining`, `eth_hashrate`, the uncle methods) are no longer in the table.
  - `EthereumWalletProvider`'s constructor takes eip-1193 0.7's `EIP1193WindowWalletProvider`.

  One runtime fix that follows from the corrected type: the account announced with a pending `eth_signTypedData` (v1) request is now read from its second parameter, where v1 puts it. It was read from the first, which holds the typed data, so the account was dropped.

### Patch Changes

- Updated dependencies [4260f8d]
  - @etherplay/wallet-connector-ethereum@0.2.0

## 0.14.0

### Minor Changes

- 233304b: An app can BRING its own wallet, and a wallet can declare that it NEVER PROMPTS.

  **This is additive.** No existing setting, state or behaviour changes: a caller that supplies neither gets today's library exactly. Discovery is still the default, and a wallet that says nothing about prompting is still treated as one that prompts.

  ## `wallets`: hand the connection the wallets it is about

  ```typescript
  const world = createConnection({
  	targetStep: 'WalletConnected',
  	chainInfo: {id: 31337, name: 'World', provider: worldChainProvider},
  	storagePrefix: 'world:',
  	wallets: [
  		{
  			info: {uuid: 'world:1', name: 'World Wallet', icon: '', rdns: 'io.example.world', autoApproves: true},
  			walletProvider,
  		},
  	],
  });

  await world.ensureConnected(); // one wallet, so no picker is ever shown
  ```

  `createConnection` could only DISCOVER wallets, over EIP-6963 on `window`, so an app with a wallet of its own (a chain running in the tab with a generated key, a burner signer, a custodian over RPC, a test double) had to subclass its connector and override `fetchWallets` to announce a single handle, inheriting `createAlwaysOnProvider` and `accountGenerator` unchanged. **Delete that subclass.**

  **Supplying `wallets` replaces discovery for that connection**: no `eip6963:requestProvider` is dispatched, no announcement is listened for, and `connection.wallets` is exactly your list. That is the point rather than a side effect. A wallet your app constructed belongs to ONE connection, while EIP-6963 is page-wide, and conflating the two populations is not something a consumer can undo afterwards. To offer both, run two connections (each with its own `storagePrefix`) or pass a list containing both.

  `wallets: []` means "no wallets", NOT "discover some": an empty list is still a supplied list, because `wallets: maybeList ?? []` is an ordinary thing to write and falling back to discovery there would quietly enrol every extension in the page into a connection you meant to keep to itself. Pass `undefined`, or omit the key, to ask for discovery.

  `walletConnector` is unchanged and remains what it was for: a different CHAIN FAMILY, where the provider type, the always-on provider and account derivation change together.

  ## `autoApproves`: a wallet that asks the user nothing

  ```typescript
  info: {uuid, name, icon, rdns, autoApproves: true}
  ```

  `WalletInfo.autoApproves` says there is no dialog to wait for. **Absent means it prompts**, which is every wallet discovered over EIP-6963. Read it with the exported `walletPrompts(info)` so the default is not re-derived per consumer.

  **The library acts on it in exactly one way: it announces no `PendingRequest` for such a wallet.** `connection.pendingRequests` stays empty and `connection.onRequest` emits nothing for it, because that list means "your wallet is holding something and is waiting for you", and nothing can be outstanding with a wallet that answers synchronously. A modal saying "your wallet will ask you to confirm this in a moment" is describing an event that never happens, and previously every consumer had to re-infer that from a fact only the wallet knows. The decision is made when a request STARTS and kept for its lifetime, so switching wallet mid-request neither silences a prompt that is on the user's screen nor announces one that never was.

  Nothing else in the flow changes: the connect flow, `WaitingForSignature` and the account picker behave as they do for any other wallet. `requestSignatureAutomaticallyIfPossible`, `useCurrentAccount` and your own rendering remain the controls, and `walletPrompts` is how you decide. Reasoned through in `docs/adr/0005-a-wallet-can-declare-that-it-never-prompts.md`.

  If you consume `pendingRequests` as a general activity indicator rather than as "the user is being asked", note that it now reports nothing for such a wallet. That is the intended meaning of the list; your own provider calls are yours to track.

  ## `connection.wallet.info`

  The connected wallet state now carries the `info` of the handle it came from (name, icon, `autoApproves`), stamped by the library. "Which wallet am I connected to" and "does it ask the user anything" no longer require matching `mechanism.name` against `connection.wallets` by hand.

  ## `walletConnector` and `wallets` do not select an overload

  `walletConnector` used to discriminate between two `createConnection` overloads, one requiring it and one requiring its absence. That made three ordinary call shapes fail or misfire: a settings object spread in with the key conditionally present matched NEITHER overload, a value typed `WalletConnector<P> | undefined` matched neither, and `walletConnector: undefined` written out compiled while silently selecting the other one.

  Only `targetStep` and `walletOnly` select an overload now, so all three shapes compile and mean what they look like, and `wallets` did not arrive as a second such trap:

  ```typescript
  createConnection({...base, walletConnector: maybeConnector});
  createConnection({...base, walletConnector: undefined});
  createConnection({...base, ...(useCustom ? {walletConnector} : {})});
  ```

  The provider type is inferred from whatever mentions it (`walletConnector`, `wallets`, or a `chainInfo` carrying a `provider`) and defaults to `UnderlyingEthereumProvider` when nothing does, which is exactly what the removed overloads said. `walletHost` is still required precisely when a popup is reachable. Both settings are declared `?: T | undefined`, so the explicit-`undefined` form also compiles in an app using `exactOptionalPropertyTypes: true`. One deliberate loosening: a `chainInfo.provider` of a non-Ethereum type now infers that type instead of failing to match, which can only reach a caller who was already pairing it with the wrong connector.

### Patch Changes

- Updated dependencies [233304b]
  - @etherplay/wallet-connector@0.2.0
  - @etherplay/connect-core@0.7.3
  - @etherplay/wallet-connector-ethereum@0.1.1

## 0.13.0

### Minor Changes

- 1b30c72: A connection failure now says WHY, in a closed vocabulary you can switch on: `reason`.

  **Delete your error-classification module.** If your app has one that sniffs `cause` for host refusal shapes, matches on message text, or decides "this was a cancellation" from the ABSENCE of a `cause`, that is now the library's job and it does it from the inside, where the answer is actually known. The one thing left for you is telling one wallet-host refusal from another, and that is `cause.type` (see below).

  **This is ADDITIVE.** `message`, `cause` and `code` are unchanged on every single path, including `'Connection cancelled'` for an acknowledged `addressUnavailable`. Code that ignores `reason` behaves exactly as it did today. Nothing is deprecated and nothing moved.

  `ConnectionFailure.reason` is one of:

  | `reason`                           | What happened                                                              | What to do                                                |
  | ---------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- |
  | `cancelled`                        | the user closed or dismissed the connect flow                              | nothing: they decided                                     |
  | `address-unavailable-acknowledged` | the user acknowledged an `addressUnavailable` instruction                  | nothing: also a decision                                  |
  | `superseded`                       | a newer `ensureConnected` naming a different address took the account slot | retry if you still want it: your app asked for two things |
  | `unreachable`                      | came to rest, nothing in progress, nothing can be initiated                | **report it**: this is an outcome, not a silent no-op     |
  | `wallet-rejected`                  | the wallet prompt was declined (EIP-1193 4001)                             | offer a retry                                             |
  | `wallet-unavailable`               | the wallet cannot authorise accounts (4100)                                | retrying will not help: unlock or configure the wallet    |
  | `no-accounts`                      | the wallet answered with an empty account list                             | report it: it looks like a refusal and is not one         |
  | `cross-origin-blocked`             | the wallet host refused a cross-origin request                             | offer the onchain delegate path, not another popup        |
  | `host-refused`                     | the wallet host refused for a reason of its own                            | show `message`; read `cause.type` to tell refusals apart  |
  | `failed`                           | anything else, with the underlying error on `cause`                        | show `message`, offer a retry                             |

  **The same field is on `connection.error`**, which your app renders, and for one event the two carry the same value: the thrown failure copies the resting error's reason rather than re-deriving it, so the banner and the caught error cannot tell the user different stories. Internally the field is REQUIRED on the connection's error type, so the compiler enumerates every producer instead of leaving the next one to remember.

  **The two dismissals are told apart by `reason`, not by shape.** An acknowledged `addressUnavailable` still carries `message: 'Connection cancelled'`, exactly as `cancel()` does, so every "a refusal maps to cancelled" path you already wrote stays correct and nobody paints a red error over a decision the user made deliberately. The opposite case is the one that changes what you can do: `unreachable` and `superseded` were already reported honestly (`could not reach ...`) but were indistinguishable from each other and from a cancellation-shaped no-op, so the hang the previous release removed was arriving as silence.

  **`superseded` is new information, not just a new label.** Nothing recorded it before: a connection has one wallet, one account and one `addressUnavailable` slot, so a second `ensureConnected` naming a different address supersedes the first, and the first saw exactly what it would have seen if the target were genuinely unreachable. It is now detected from a per-connection registry of live address-bound requests.

  **Wallet-host refusals are passed through, deliberately.** The host is deployed separately and picks its own vocabulary, so only the types this library can verify are mapped (`cross-origin-blocked`, from `@etherplay/connect-core`, and its own popup's cancellation). Anything else is `host-refused` with the host's own `type` left intact on `cause`: read `(err.cause as {type?: string})?.type`. Inventing a member per host word would be a claim this package cannot check.

  **New members may appear in a MINOR version, so keep a `default` branch.** A union the type system can exhaust is worth having and that is its price. `failed` is a catch-all, so most future causes will need no new member at all, and anything that does get one was indistinguishable from a generic failure before it existed. The trade is written down in `docs/adr/0004-a-failure-says-why-with-a-safe-default-shape.md`.

## 0.12.0

### Minor Changes

- e0a3d76: `ensureConnected` delivers the TARGET it documents: the account and wallet you name are part of it, the steps are ordered, it always answers, and an unavailable address becomes a state the user can read and answer.

  The docs already said `ensureConnected` "promises a TARGET... so it must do whatever reaching that target takes". The code compared steps. Four things follow from closing that gap; the first is the one to read.

  **1. An address or wallet name YOU pass is now part of what satisfies the call — this is the risky change.**

  `canResolve` used to look at the step alone, so a connection already at rest at the requested step resolved INSTANTLY while holding a different account, having done nothing: the address was honoured only on the path where a connect happened to occur, which made the argument silently conditional on state you cannot see. It now resolves only when the connection is on the wallet you named and can ACT as the address you named (connected, not locked, actually holding that account), and otherwise initiates an attempt.

  **So a call that used to resolve instantly can now raise a wallet prompt.** That is intended, and it is the change to look at when upgrading. It only affects calls that pass a mechanism naming an address or a wallet name; a bare `ensureConnected()` (and `ensureConnected({options})`) is unchanged, which is all but one call site across the consumer tree. It cannot loop: at most one attempt is made per announcement the wallet makes, and an attempt never starts another off its own result.

  An address the library REPLAYS from the connection's own state (the locked-wallet reconnect) is still only a preference and still degrades to an ordinary connect. Fixed alongside: that reconnect used to replace your mechanism with the stored one, which discarded your address at exactly the moment it mattered. It now reuses the stored wallet NAME and keeps your address.

  **Type change:** the `WalletConnected` overloads now resolve to `ConnectedWithWallet` (`WalletConnected | SignedIn`-with-wallet) rather than `WalletConnected`, because ordering the steps means a signed-in connection satisfies that target and is handed back as itself. `account.address` and `wallet` are on both variants; code that spelled out `WalletConnectedState` for the result, or switched on `step` without a default, needs a look.

  **2. The steps are ordered everywhere, from one array.**

  `SignedIn` implies `WalletConnected` implies `WalletChosen`. That was implemented for `WalletChosen` and then compared exactly for the other two, so a connection resting at `SignedIn` and asked for `WalletConnected` satisfied nothing, initiated nothing, and HUNG. The order now lives in one place that `isTargetStepReached`, the store's own check and `ensureConnected` all read.

  **3. `ensureConnected` always answers, with no timeout.**

  No timer, deliberately: a human is in the loop, so any timeout is either too long to be useful or short enough to cut a user off mid-decision, and it would report "timed out" about a wallet dialog that is open and healthy. The rule is narrower: **waiting is only legitimate while something is actually in progress**, where that means an attempt this call started, a wallet prompt, or a decision the user has ON SCREEN (a picker, an account list, a wrong chain on a `WalletConnected` target, the new state below). If the target is unsatisfied, nothing is in progress and nothing can be initiated, the promise settles immediately instead of waiting forever. Two silent hangs are gone with it: the one above, and a connection resting at `WalletChosen` asked to connect, which now upgrades. Every resting entry state is crossed with every target and mechanism in a new enumeration test.

  Also fixed, both found by reviewing this change rather than by the tests: `ensureConnected` could REJECT with "nothing is in progress" about an attempt it had just started and which then reached the target (the state cannot show an attempt that has not published yet, so an attempt in flight is now tracked directly); and a `SignedIn` target could wait indefinitely at `WalletConnected` for a signature the user could no longer be asked for, because the wallet had since locked or moved account.

  One case worth knowing: with the default `requestSignatureAutomaticallyIfPossible: false`, a `SignedIn` target on an already-connected wallet still rests at `WalletConnected` waiting for YOUR "sign in" button, because prompting over the top of it would ask for a signature you deliberately deferred. `{requestSignatureRightAway: true}` now makes `ensureConnected` request it itself (previously that option was ignored unless a connect happened), and it asks for the signature rather than reconnecting, so the wallet is prompted once.

  **`ensureConnected(step, undefined, options)` now honours `options`.** The third argument was dropped whenever the second was an explicit `undefined` mechanism, which is exactly how a caller with options and no wallet to name writes the call.

  **4. An address the wallet cannot offer is a resting state, not a throw and not a teardown.**

  New `connection.addressUnavailable: {requested, walletName, selected, available, message}`, published beside `error` because nothing failed: the wallet works, it is on another account, and only the user can move it. The connection stays CONNECTED, on the account the wallet does offer, rather than being torn down as a failed attempt was (every failure state carries `wallet: undefined`). Render `message` as an instruction, not a red banner. Two ways out, and an app should offer both:

  - the user switches account in their wallet, and the original request proceeds on its own — no further click in your app;
  - the user acknowledges it with the new `connection.acknowledgeAddressUnavailable()`, which settles the pending `ensureConnected` as `ConnectionFailure('Connection cancelled')`, the same shape you already treat as "the user chose not to", so existing refusal handling covers it. **Only that method means cancelled**, and only for the address it was showing: the state is also cleared by an app calling `connect()` itself, by a `useCurrentAccount` store following the wallet, and by the state ceasing to be true, and none of those is reported as a cancellation.

  One address-bound request stands at a time. Two calls naming different accounts cannot both be satisfied by one connection, so the newer supersedes and the older is answered with an honest `could not reach ...` rather than a cancellation. Two accounts ready at once is what two connections with different `storagePrefix`es are for.

  Only an address YOU named produces this. `connect({type: 'wallet', address})` and `connectToAddress(address)` still fail the attempt, unchanged: they drive the flow from the user's choice and hold no promise to settle it with.

  `selected`, `available` and `message` describe the wallet AS IT IS NOW: they are re-derived when the wallet announces an account change, and the whole state clears itself if the wallet ends up offering `requested`. An instruction that names an account the user has already left is not one they can follow.

  `available` is what the wallet is EXPOSING, not what the user owns. MetaMask reports every permitted account; Rabby (among others) reports only the account it is currently on, so the list is often a single entry that does not contain the requested address even though the user is holding it. Render `message` as the instruction and treat the list as detail, worth showing only when it has more than one entry; "absent from `available`" does not mean "the user does not have it". The switch-in-the-wallet path is carried by `accountsChanged`, which every wallet emits, so it works on those wallets too and needs no button in your app. Asking the wallet to open its own account picker (EIP-2255 `wallet_requestPermissions`) is deliberately not added yet: it needs a new optional wallet-provider capability and support varies per wallet, and a button that silently does nothing is worse than a sentence that works everywhere.

  **Also new: `canActAs(address)`,** on the store and as a standalone `canActAs(connection, address)`. It answers "can this connection sign as that address right now" and initiates nothing, so it is safe to call while rendering. `connection.account.address` cannot answer it: that is the address the connection AGREED on, and it is deliberately left untouched when the wallet locks, is revoked, or the user switches account behind the connection's back. A consumer that compared it by hand skipped its `ensureConnected` call for a LOCKED wallet, let the transaction out, and reported the provider's `{code: 4001}` as "Transaction rejected by user" about a prompt nobody was shown.

  **Fixed in passing:** an address you pass is lowercased at the boundary before it is matched against the wallet's accounts. A checksummed address (anything produced by viem) failed to match a wallet holding that very account. That was a papercut while it merely failed an attempt; with the address now a requirement, it would have told the user to switch to the account they are already on.

  **Your UI has more to render now, and the README says which.** With no timeout, a state where `ensureConnected` waits is a state your app must show, and the list is cross-cutting rather than per-step: `wallet.status === 'locked'` (remedy `unlock()`), `disconnected` with `wallet.accountChanged` (`connectToAddress`), `wallet.invalidChainId` (`switchWalletChain`), `connection.addressUnavailable` (its message), `connection.pendingRequests`, and `error`. A locked wallet is the one most often missed, because `step` stays `WalletConnected` and `account.address` is unchanged: only `wallet.status` and `canActAs` know. See "What your UI has to render" in the README, and the demo's `NeedsTheUser.svelte`, which renders all of them above the step switch in one component; the wallet demo also shows the named-account flow end to end (purchase, then replace it as the same account).

  Reasoned through in `docs/adr/0003-ensure-connected-promises-a-target-and-always-answers.md`, which amends ADR-0002 for `ensureConnected` only.

## 0.11.2

### Patch Changes

- bf535b8: `switchWalletChain` now has one exit instead of eight, and says what state it refuses from.

  No behaviour change beyond one message. The function ended with eight `set` calls doing the same two things in different orders, each repeating an `if ($connection.wallet)` guard and each free to decide for itself whether to attach an error. That freedom is what produced the stale-banner bug fixed alongside this: an error set on the way past a recovery that then succeeded.

  There are now two named exits, "a prompt is up, and which one" and "the prompt is over, with or without an error", so the rule is visible in the shape rather than remembered at each site: **the error is set by whoever gives up, and by nobody on the way past.** When there is no error, the field is omitted rather than set to `undefined`, so a successful switch does not silently clear an unrelated one the app has not shown yet.

  The message when there is no wallet was `invali state`, and is now `invalid state: no wallet to ask`. If you were matching on that string, which the typo made unlikely, it has changed.

  `wallet.switchingChain` still publishes `'switchingChain'` and then `'addingChain'`, and a test now pins that ORDER. The distinction is not cosmetic: "add this network" is a different question from "switch network", and it is what ADR-0001 lets these two calls bypass the always-on wrapper for, so collapsing the two values into a boolean would be a decision to announce them through the wrapper instead.

## 0.11.1

### Patch Changes

- 76aed67: Stop reporting a failure after a chain switch that succeeded.

  `switchWalletChain` set `error: 'Failed to switch to <chain>'` on the connection before throwing, and that throw lands in the function's own `catch`, which recovers by adding the chain through `wallet_addEthereumChain`. When the add succeeded, the recovery path spread `...$connection` on its way out and carried the stale error with it, so the user ended up on the requested chain with a banner saying it had failed. Consumers render `error` as exactly that.

  The rule now: whoever gives up sets the error, and nothing sets one on the way past. A non-null result from `wallet_switchEthereumChain` is still a failure rather than a value, and is still reported by throwing, which is what triggers the recovery.

  The give-up branch also keeps what the wallet actually said as `error.cause`. `Chain "X" is not available on your wallet` is this library's summary, reached both from a refusal and from a wallet reporting its error as a result, and the underlying reason used to be dropped.

- 6cacc43: `getSignatureForPublicKeyPublication` now reports its failures as a rejection, like `getDelegation` does.

  It was declared `(): Promise<`0x${string}`>` but was not `async`, so its two failure paths (`Not signed in`, and a hosted account with no stored signature) left the function **synchronously**. `getDelegation` beside it is async, so its identical-looking `throw` became a rejection: two siblings on the same object, both typed as returning a promise, failing in two different ways, with nothing in either signature to warn a caller.

  The cost was silent for the usual `try { await ... } catch`, which catches both, and real for `getSignatureForPublicKeyPublication().catch(showTheReason)`, which never ran its handler and let the exception escape instead.

  If you are one of the rare callers that wrapped the CALL rather than the await in `try`/`catch`, that `catch` no longer fires; move it to the promise. Both methods now behave the same way, which is the point.

## 0.11.0

### Minor Changes

- 9fbd7b5: Announce wallet requests on the connection rather than on the wallet, so the announcement survives a state that has no wallet at all.

  The same class of bug as the erasure fixed in 0.10.0, found from the consumer side, and reached through a `wallet` object that is not rebuilt but REMOVED.

  **`connection.pendingRequests` is where the list lives now. `wallet.pendingRequests` is deprecated.**

  0.10.0 taught every `wallet: {...}` rebuild to copy the live list from the wrapper. That does nothing for the paths that build no wallet at all, and they are on the same road: `connect` sets `wallet: undefined` on entry, and `setConnectionFailure` tears the wallet down entirely so that a failed attempt cannot keep routing requests (including read-only `eth_call`) through the failed wallet. That reasoning is right for reads and wrong for the announcement: the user's wallet is still holding the prompt, the wrapper still has it, and there was nowhere left to read it from. On the success path the gap is transient. After a FAILED reconnect it is not: the flow rests on a step with `wallet: undefined` while the request sits in the wallet, unannounced, for as long as the user leaves it there — the original bug's symptom by a different route.

  A field whose value must be copied at every construction of its container is a field in the wrong container. The list describes what the always-on wrapper is holding, and the wrapper outlives any particular wallet state. It is now stamped in the store's single `set`, so every published state reports what the wallet is actually holding, including states that carry no wallet. That is the single state-construction point ADR-0001 recorded as the durable fix and left open.

  The rule is carried by the type rather than by discipline: `set` accepts the published shape _minus_ `pendingRequests`, so a construction site cannot supply the field at all, and the ten copies the previous release added are gone. `set` also preserves the identity of `pendingRequests` and of `wallet` when the list has not changed, so an unrelated publish no longer invalidates `derived` stores, `{#key}` blocks or effect dependencies on request churn.

  **Migration**: read `connection.pendingRequests` instead of `connection.wallet.pendingRequests`. Nothing else changes. `PendingRequest` is byte-for-byte the same type: same `kind` union, same optional `purpose`, same `account`. The deprecated mirror is still populated, from the same read in the same statement, so the two cannot disagree; it will be removed in a later major.

  Not breaking for a consumer that READS the state. It IS breaking for one that CONSTRUCTS a `Connection` object (a test fixture, a mock store): the type has a new required `pendingRequests` property, so such a literal needs `pendingRequests: []` added. The server-rendered initial value gains the same empty list, which is identical on both sides and so is not a hydration difference.

  **No behaviour change to `connect()`. The asymmetry with `ensureConnected()` is documented rather than removed.**

  On a locked wallet the two differ: `ensureConnected()` reconnects, while a bare `connect()` opens the wallet picker, which drops the current wallet. That reads as a bug from outside, and was reported as one, because a consumer's navbar calls `connect()` while its Send path calls `ensureConnected()`. It is intended. `connect()` starts the flow from the USER'S CHOICE: with nothing naming a wallet it opens the picker, from any state, which is what makes a switch-wallet button work, and it does not acquire a second meaning based on `wallet.status`. `ensureConnected()` promises a usable connection at a target step, so it must repair one. `unlock()` is the narrow remedy in between and is the call to reach for on a locked wallet: it prompts and keeps the step, the account, the mechanism and the wallet. `wallet.status` is published so a UI can route on it and offer "Unlock" rather than "Connect"; for `status: 'disconnected'` the equivalent is `connectToAddress(wallet.accountChanged)`.

  What made that asymmetry look destructive was the announcement bug above rather than the routing: the picker's teardown also erased whatever the wallet was still holding, so a parked transaction vanished from the app's view while sitting on the user's screen. It no longer does. The difference now costs a click, not a transaction the app can no longer see. All three behaviours are pinned side by side in `test/locked-wallet-reconnect.test.ts`, each with a transaction parked throughout, so collapsing any one of them into another fails.

  Known limit, in the README and pinned by a test: `ensureConnected()`'s reconnect reuses the connected address as a demand, so unlocking with a _different_ account selected fails the attempt and tears the wallet down. The announcement survives it, and `unlock()` is unaffected.

  **Also fixed, same rule, found while in here:** two paths inside `connect` dropped the wallet from the state without tearing it down, leaving the wrapper holding it with its status still `connected` — so it would keep SIGNING for a state that showed no wallet. They are the bare `connect()` that lands on `MechanismToChoose`, and the launch of a sign-in popup by a user who was already wallet-connected. (Under `prioritizeWalletProvider`, the popup teardown also stops reads routing through that wallet for the popup's duration; they fall back to the configured endpoint, which is the same trade `back()` and `cancel()` already make.) And `disconnect()` no longer unsubscribes from the wrapper's request events: nothing re-subscribed, so a disconnect silenced request announcements for the rest of the connection's life.

- 20e38fe: Fix two ways a flow could strand the user: a reconnect that failed on the wrong account, and a sign-in popup nothing could cancel.

  **A replayed address is a preference; an address you named is a demand.**

  `ensureConnected()` reconnects a locked wallet by replaying the mechanism the connection already had, address included, which is what keeps an ordinary unlock from bouncing a multi-account user into `ChooseWalletAccount`. But the user is free to unlock on a DIFFERENT account, and the replayed address was treated as a demand: `connect` threw `could not find address 0x...`, which landed in the catch and tore the wallet down. The reconnect performed the very teardown it exists to prevent, one step later, on the ordinary "locked my screen, came back on my other account" path.

  A replayed address now degrades to an ordinary connect, landing on the account the wallet actually offers with `mechanism.address` and `account` updated to say so, which is what the caller asked for: it asked to be connected and named no account. An address YOU name (`connectToAddress(a)`, `connect({type: 'wallet', address: a})`) is unchanged and still fails the attempt, because connecting to a different account would answer a question nobody asked.

  **`connection.cancel()` now actually cancels a sign-in popup.**

  `PopupPromise.cancel()` was an empty `TODO`, so cancelling returned the store to `Idle` while leaving the promise `connect()` returned pending for good, with the popup window still open behind it. An app doing `await connection.connect({type: 'email'})` and offering a cancel button waited forever. It now closes the window and settles the promise, rejecting internally with `type: 'cancelation'`, which `connect` already reads to tell a cancellation (nothing to report) from a refusal (a reason the app must surface).

  Settling that promise wakes `connect`'s own failure handler, which rests on `Idle`, so it now only acts when it still owns the flow: `cancel()` and `back(step)` have already chosen where to come to rest, and `back('MechanismToChoose')` during a popup would otherwise have bounced the user to `Idle` a microtask later. The same ownership check fixes a latent bug where launching a second popup rejected the first, whose handler then landed on `Idle` on top of the second attempt.

### Patch Changes

- c1686d1: Enforce the wallet-teardown invariant in one place instead of eleven.

  No behaviour change: this is the rule that was already written on `teardownWallet` and in the README, moved from eleven hand-written call sites into the one function that publishes state. A state with no `wallet` now tears the live wallet down as it is published, so the always-on wrapper cannot keep routing (or, while its status is `connected`, SIGNING) for a state that shows no wallet. `WaitingForWalletConnection` is the one exception, being `connect`'s own in-progress step, which shows no wallet precisely because it is in the middle of registering one.

  Two of those eleven sites were missing until this release, which is the point: an invariant spread across a growing number of call sites is a rule that holds until someone writes the next site. It is the same treatment `pendingRequests` received, and for the same reason.

  Established empirically before being changed: asserting the invariant inside the publish function passed the whole suite, so exactly one exception exists. Removing the enforcement afterwards fails five tests across two files, so it is pinned by behaviour rather than by shape.

## 0.10.0

### Minor Changes

- 6acb51a: Announce the two wallet signatures that opened a popup nobody could see.

  `getDelegation` and `getSignatureForPublicKeyPublication` signed through `_wallet.provider`, one level above `alwaysOnProviderWrapper`. The wrapper is what tracks in-flight wallet requests, so `onRequest` never fired for them and `wallet.pendingRequests` stayed empty for their whole duration. Both now go through the wrapper, which makes the consumer logic that already reads `pendingRequests` correct rather than adding a second mechanism beside it. **Consumers get this on the version bump with no code change.**

  The symptom was worst on the request that deserved it least. In reveal-or-die, pressing "Buy an avatar" opened MetaMask asking for a signature with no dialog, no explanation, and no way to tell what had asked, because jolly-roger decides whether to show its "Wallet Action Required" modal from `wallet.pendingRequests`. For a signature that grants a browser key authority to act for the user's account, an unexplained popup is exactly the shape a phishing prompt takes, and a careful user is right to refuse it.

  The gap was incidental rather than designed. `plans/rpc-request-tracking.md` decided not to track the `signMessage` path because it "already has its own `WaitingForSignature` step", which was true of `_requestSignature`, its only caller at the time. Two functions written later inherited that exemption without inheriting the step, so they were covered by nothing at all. The rule is now written down in `docs/adr/0001-wallet-requests-are-announced-through-the-wrapper.md`: every request that reaches the user's wallet goes through the wrapper, so that it is observable, because a request the user must answer and the app cannot see is one nothing can explain, cancel, or recover from.

  **New: `AlwaysOnProviderWrapper.signMessage(message, account, {purpose})`.** A dedicated surface rather than a call through the generic `provider.request` path, for two reasons that are invisible from the call site. The generic path refuses signing methods when the wallet is on a chain other than the connection's, but `getDelegation` is explicitly allowed to mint a credential for another chain (`{chainId: 31337}` on a chain-1 connection is supported and tested), so it would have rejected correct requests. And `@etherplay/connect` is chain-agnostic over `WalletProviderType`, so it cannot build a `personal_sign` call itself. Delivery is byte-for-byte what `EthereumWalletProvider.signMessage` did: routing a signature through it changes who can see it and nothing else.

  **New: `PendingRequest.purpose`**, `'delegation' | 'public-key-publication'`, optional. `kind: 'signature'` only supports "your wallet is asking for something", and the reported problem was a user who could not tell what had asked. Absent means the app asked directly through `connection.provider`, where it already knows what it sent. `PendingRequest`, `RequestEvent`, `RequestEventHandler` and `RequestPurpose` are now re-exported from `@etherplay/connect`, so a consumer naming the request does not need a second dependency.

  Sign-in is deliberately unchanged and remains the one exception: `requestSignature` keeps signing through `_wallet.provider` and keeps `step: 'WaitingForSignature'` as its signal. Announcing it here as well would open two modals at once in consumers that render a dialog from that step and another from `pendingRequests`, which jolly-roger does. The ADR records that if `WaitingForSignature` is ever removed, sign-in moves onto the wrapper in the same change, and a test pins it meanwhile.

  Implementers of `AlwaysOnProviderWrapper` outside this repo must add `signMessage`. The bundled Ethereum connector and the test doubles in this repo are updated.

- a9f3ff2: Stop erasing a wallet request that is still outstanding, and say who must answer it.

  Every wallet-state rebuild in `createConnection` asserted `pendingRequests: []`. That erased an outstanding request **permanently**, because the store's mirror of the list is only written on request events and the next event for that request is the one that ends it, which writes an empty list too. Nothing ever put it back, so the user was left holding a wallet popup the app believed did not exist. All nine sites now read `alwaysOnProviderWrapper.getPendingRequests()`, which is authoritative.

  The triggering flow is an ordinary one rather than an exotic one: **a send against a locked wallet raises the connection flow**, so `connect()` runs while the wallet is still holding the transaction and rebuilds the state underneath it. Confirmed from a real locked-Rabby session, where the app reported `step: WalletConnected`, `wallet.status: connected`, `pendingRequests: 0` and its own dispatch count at `1` with a transaction genuinely in flight, and now reproduced in `test/announced-requests.test.ts`.

  The wallet event handlers were never at fault: `onChainChanged` and `onAccountChanged` spread the existing wallet state and preserve the list. Only the paths that build a wallet object from scratch (`connect`, `restoreWalletChosenAfterFailedConnect`, `selectWallet`) dropped it.

  Downstream this cost more than a missing modal. jolly-roger built a parallel `$inFlight.dispatching` ledger that its wallet-action modal, its escape hatch and its unload guard all consult, because all three went silent when the list was emptied. That ledger still earns its place (it also covers sends signed by a local signer, which no wallet is asked about), but the reason it had to outrank `pendingRequests` is now gone.

  **New: `PendingRequest.account`**, the address expected to answer: the signer of a signature, the `from` of a transaction. Now that the list survives a rebuild, a request can outlive the wallet state it started under, and the user is free to switch wallet or account while one is outstanding. "Something is pending" therefore has to be answerable with "pending for whom", or a consumer will tell the user to approve in whichever wallet is current, which after a switch cannot answer it. Read per method rather than positionally, because `personal_sign` takes `[data, address]` and `eth_sign` takes `[address, data]`, the reverse; each branch is shape-checked, so an unreadable request loses the address and keeps the announcement rather than reporting a confident wrong answer.

  Known limit, recorded in ADR-0001: the list is not per-wallet, so a request outstanding against a wallet the user has switched away from is still reported, under the new wallet's state. `account` makes that detectable. The wrapper does not mark or drop such a request, and if it ever does it should mark rather than drop, since dropping would resurrect the erasure bug in a narrower form.

### Patch Changes

- Updated dependencies [6acb51a]
- Updated dependencies [a9f3ff2]
  - @etherplay/wallet-connector@0.1.0
  - @etherplay/wallet-connector-ethereum@0.1.0
  - @etherplay/connect-core@0.7.2

## 0.9.1

### Patch Changes

- @etherplay/connect-core@0.7.1

## 0.9.0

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

## 0.8.0

### Minor Changes

- 3951c0c: Add `targetStep: 'WalletChosen'` — let the user pick a wallet via EIP-6963 and read through its provider without going through the connect/accounts flow.

  ## What this adds

  A new `TargetStep: 'WalletChosen'` and a new `selectWallet(name?: string)` method on the connection store. When the user picks a wallet, the wallet's provider is set on the always-on wrapper so reads route through it (when `prioritizeWalletProvider` is true), but **no accounts are requested** and **signing is refused** (status: `'disconnected'`). The wallet is in the `WalletChosen` step — chosen but unconnected.

  The motivating consumer is a blockchain indexer that only calls `eth_chainId`, `eth_blockNumber` and `eth_getLogs`: it wants the user's own wallet as its node (a genuinely decentralised read path) but has no need for accounts or signing, so requiring `eth_requestAccounts` is friction that buys nothing.

  ## How a consumer opts in

  ```typescript
  import {createConnection} from '@etherplay/connect';

  const connection = createConnection({
  	targetStep: 'WalletChosen',
  	chainInfo,
  	prioritizeWalletProvider: true, // route reads through the wallet
  	autoConnect: true, // restore the last choice on reload
  });

  // Let the user pick a wallet (or auto-select if only one is installed):
  await connection.selectWallet();

  // Reads now route through the wallet's provider:
  const blockNumber = await connection.provider.request({method: 'eth_blockNumber'});

  // Signing is refused with code 4001:
  // await connection.provider.request({method: 'personal_sign', ...}); // → rejected

  // Later, if the user wants to sign (upgrade to WalletConnected):
  await connection.connect({type: 'wallet'});
  ```

  ## Design decisions

  **New `TargetStep` rather than just setting the provider at selection time.** The state machine needs a new resting point (`WalletChosen`) between `WalletToChoose` and `WalletConnected`. None of the existing steps fit: `WalletConnected` requires `account: {address}`, which we don't have. The new step gives the consumer a clean `isTargetStepReached` and auto-connect that restores the choice without requesting accounts.

  **`prioritizeWalletProvider` controls read routing, unchanged.** When `true`, all reads route through the wallet (the decentralised read path). When `false`, reads fall through to the configured endpoint and the wallet is only used for signing (rejected when not connected). The concern about bulk `eth_getLogs` backfill through a relay (Coinbase Wallet relays over wss) is a consumer-level performance decision: a consumer who wants identity reads through the wallet but bulk reads through the configured endpoint can use the wallet's provider directly for identity reads and the always-on provider for bulk reads. Introducing a third routing mode would be a side effect, not a deliberate design.

  **Disconnecting must not silently deselect.** If the user upgrades from `WalletChosen` to `WalletConnected` (by calling `connect()`) and the connection fails (e.g., the user rejects the accounts prompt), the `WalletChosen` state is restored — the wallet provider stays set and reads keep routing through it. The choice is not thrown away. `disconnect()` still fully clears the wallet (including the persisted choice) and transitions to `Idle`; that is the explicit "I don't want any wallet" action.

  **Signing is still refused when not connected.** The existing rejection with code 4001 for signing methods on an unconnected wallet is unchanged.

  ## Real-wallet verification

  MetaMask, Rabby and Coinbase Wallet all allow `eth_chainId` and `eth_getLogs` from an unconnected EIP-6963 provider without prompting. Only account-revealing methods (`eth_accounts`, `eth_requestAccounts`) and signing methods require authorization. The feature is viable for all three wallets.

  ## Picker guidance

  With several wallets installed, `selectWallet()` (or `ensureConnected()`) lands on `WalletToChoose`. On a WalletChosen-target store, wire that picker's handler to `connection.selectWallet(name)`, not `connection.connect({type: 'wallet', name})` — `connect` is the deliberate **upgrade** path and pops `eth_requestAccounts`, the friction this feature exists to remove. (An upgrade still satisfies the target; it is just not what a read-path user clicked for.)

  ## Review fixes folded in

  - **Failed upgrade keeps routing.** The WalletChosen-restore path in `connect()` now re-registers the wallet on the provider wrapper and the chain watcher, and restores the wallet that was CHOSEN — even when the failed upgrade targeted a different one. An early failure (`eth_chainId` throwing mid-upgrade) used to restore a `WalletChosen` state that had silently stopped routing reads through the wallet and stopped tracking its chain, and a late failure on a DIFFERENT wallet used to leave that wallet as the read path: a refused accounts prompt on wallet B must not silently move the read path the user had chosen on wallet A.
  - **Empty accounts answer restores too.** A wallet answering `eth_requestAccounts` with `[]` restores `WalletChosen` — exactly like a rejected prompt — instead of dropping the choice.
  - **No wallet routing outside wallet-bearing states.** `cancel()`, `back()`, failure rests and auto-connect failures now tear the live wallet down (provider unregistered, signing refused, watchers stopped). Before, an `Idle`/picker state could keep reads — and, with a previously connected wallet, even signing — routed through a wallet the state no longer showed.
  - **`ensureConnected` typing.** The WalletChosen store overloads now expose `ensureConnected('WalletChosen', mechanism?, options?)` and declare the honest `Promise<ChosenOrBetter>` resolution (a wallet already connected or signed in satisfies the lower target).
  - **Persistence consent.** `selectWallet(name, {doNotStoreLocally: true})` keeps the choice out of storage, matching `connect()`; an unknown wallet name reports the error on the current state without throwing an existing choice away.

## 0.7.1

### Patch Changes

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

- Updated dependencies [83b841a]
  - @etherplay/connect-core@0.7.0

## 0.7.0

### Minor Changes

- c069f70: Stop persisting the origin account's entropy key, and strip it from storage that already has it.

  `OriginAccount.signer.mnemonicKey` held `originKey`, which is not one derived key: it is the entropy the entire origin account is derived from. The session signer is index 0 of the mnemonic built from it, and every other key that origin could ever derive is index 1, 2, 3 and onward. The whole account object is written to both `localStorage` and `sessionStorage` at the app's origin, so anything that got at an app's storage (an XSS, a hostile extension, a malicious front-end build) walked away with the seed rather than with the single key the session was actually using.

  The field is REMOVED, not deprecated. A deprecated field is one that keeps being written, and being written to disk is the entire problem: a `@deprecated` tag would have left every future sign-in producing the same seed at rest while telling readers not to mind. Nothing read it, in this repo or in the apps built on it, so there is nothing to migrate to. `originKey` is still computed at both derivation sites, since the mnemonic and the account come from it; it is now local to those functions and never leaves them.

  Removing the writes does nothing for the users who already have a seed on disk, which is the half that carries the security, and it does nothing about the other direction an account arrives from: the wallet host popup, which is deployed independently of the version an app ships and can still be running an older `deriveOriginAccount`. An app on this version talking to a host that has not been redeployed would otherwise receive an account still carrying the entropy key and write it straight into both storages, planting a fresh seed at rest from the release that removed it.

  So the cleanup is in three places. Every connection strips both storages in place at construction, which is what reaches apps that pass `autoConnect: false` and therefore never read their stored account at all. `saveOriginAccount` strips whatever it is handed, so nothing carrying entropy is ever persisted whoever produced it: an invariant about the storage rather than a statement about today's call sites. And the popup result is stripped as it arrives, so the account handed to the APP is clean too, whether or not it is remembered.

  The storage cleanup needs no version flag, since the field's presence is the trigger, and it is idempotent: a clean account is left byte-identical with no write at all. Each storage is cleaned WHERE IT LIES rather than by reading one and re-saving both. The two do not expire together (Safari's ITP evicts `localStorage` after seven days of no interaction while an open tab keeps its `sessionStorage`), so a cleanup that wrote both from one of them would resurrect an account into a storage it had already left. It stays behind the same `typeof window` guard as the rest, so SSR and prerender construction remains storage-inert.

  This also matters ahead of any key-rotation or kill-switch work. Rotation is defeated in advance if the seed it is meant to rotate away from is sitting in the same storage the attacker just read, because the rotated keys derive from it too.

  BREAKING for any consumer reading `account.signer.mnemonicKey`: the field is gone from the type and from the object at runtime, including for sessions restored from storage written by an older version. A consumer that needs to sign for the origin should use `signer.privateKey`, which is what signing has always used. Nothing that needed the entropy itself exists; if something did, it would have been holding the ability to derive keys the session was never granted.

### Patch Changes

- Updated dependencies [c069f70]
  - @etherplay/connect-core@0.6.0

## 0.6.0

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

- Updated dependencies [f1b1f0f]
- Updated dependencies [a9bab21]
  - @etherplay/connect-core@0.5.0

## 0.5.0

### Minor Changes

- d03ae39: Answer a permission declaration on the wallet path, and add `getDelegation` for signing one on demand.

  `permissions` is honoured by the host at sign-in, because a hosted account holds its key there and sign-in is the only moment a credential can be minted for it. A wallet-owned connection has no such constraint and no host to reach, so a declaration on one was a no-op: the app got `savedDelegations: []` and no outcomes, which reads as "nobody asked" when it did ask. That is exactly the ambiguity the per-entry outcomes exist to remove, and it is now closed from both ends.

  The types refuse a declaration where nothing could honour it: `permissions` is gone from the `walletOnly: true` overloads, and was never on `targetStep: 'WalletConnected'`. A compile error beats a promise nothing keeps. Pinned in `test/types/permissions.types.ts`.

  The types cannot cover the mixed case, where the app can reach a host but the user picks the injected wallet, so that case answers at runtime instead of ignoring: every declared entry comes back as `{granted: false, reason: 'sign-on-demand'}`, a new outcome reason meaning nothing was pre-generated because this owner is a live signer that can be asked at the moment of use. It is not a refusal, and it is distinguishable from `denied` and from never having asked, so the app calls `getDelegation` rather than offering a pointless re-prompt.

  `getDelegation({chainId, contract, deadline?})` is the one call for both shapes: a stored credential for a hosted account, a live wallet signature for a wallet one. It mirrors `getSignatureForPublicKeyPublication`, which already branches the same way over the sibling message. It returns the whole `SavedDelegation` record rather than the signature alone, because a signature is unusable without the exact `delegate` and `deadline` it was made over, both of which are inside the signed bytes; that also makes it interchangeable with `findSavedDelegation`. On a hosted account a stored credential only answers a request naming the same deadline it was signed with, and a missing one throws, since the remedy there is to sign in again rather than anything the app can do from the page.

  Consent at the point of use is worth more than consent at the door, so for a live wallet this is the better shape outright, not a fallback.

### Patch Changes

- Updated dependencies [d03ae39]
  - @etherplay/connect-core@0.4.0

## 0.4.0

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

## 0.3.0

### Minor Changes

- 57e3773: Pre-generate a second signature at derivation time, `savedDelegationSignature`, authorizing the derived session signer to act onchain on the account's behalf.

  `deriveOriginAccount` already pre-generated `savedPublicKeyPublicationSignature`, which authorizes the signer's public key to receive encrypted messages. This adds a sibling in the same style, over the new `originDelegationMessage(origin, signer.address)`, so a contract can verify "account A delegates to signer S" and attribute S's transactions to A. It is a separate message rather than a reuse of the existing one because a user who authorized a key so that "others can use this key to write encrypted messages to you securely" has not thereby authorized a key that spends gas and posts in their name: different risk, different consent, different text.

  It has to be pre-generated. A hosted account (email / OAuth) holds its key at the wallet host, not in the app, and no live arbitrary-signing capability is exposed, so sign-in is the only moment this signature can be produced. The registration transaction is submitted and paid for by a different wallet, so the account itself never needs gas or a wallet: it signs, somebody else submits.

  Two details are consensus rather than style, because the verifying contract reproduces them literally:

  - the delegate is the signer's **address**, not its public key, and it is rendered **lowercase**. The lowercasing happens inside `originDelegationMessage` rather than at the call site, so no caller can hand it an EIP-55 checksummed spelling (which is what viem returns) that then fails to verify onchain.
  - the message wording is fixed. `test/origin-delegation.test.ts` pins the exact bytes; changing them invalidates every signature ever generated and has to happen on both sides at once.

  The signature carries no nonce, index, expiry, chainId or contract address, because it asserts a permanent fact rather than a scoped authorization. The signer is derived as `keccak256(sign(originKeyMessage(origin)))` through a mnemonic, and ECDSA signing is deterministic (RFC 6979), so the same account on the same origin always derives the same signer, on every device and after any storage wipe. There is exactly one delegate per account per origin and it can never legitimately change, so replay is harmless: it re-asserts something already true, and the value forwarded in the registration transaction comes from the submitter, so a replayer spends their own gas to change nothing. Each omitted field would also require knowledge the host does not have at sign-in, turning one permanent signature into a stream it cannot generate. The accepted consequence is that one signature is valid on every chain and in every contract implementing the scheme, which is what its text says. Revocation is handled onchain by a withdrawal flag the account sets itself.

  `originKeyMessage` is untouched, and the new signature is purely additive: it does not feed back into the derivation. Both facts are pinned by tests, because any change there re-derives every existing user onto a different signer address, orphaning funds and onchain state attached to the old one with no migration path.

  On the wallet mechanism the field is `undefined`, matching `savedPublicKeyPublicationSignature`: the connected wallet is live and can sign the same message on demand. `originDelegationMessage` is re-exported from `@etherplay/connect`.

### Patch Changes

- Updated dependencies [57e3773]
  - @etherplay/connect-core@0.2.0

## 0.2.1

### Patch Changes

- 6903404: Type a `targetStep: 'WalletConnected'` connection as `walletOnly: true`, which is what it already is at runtime.

  The runtime computes `walletOnly = settings.walletOnly || targetStep === 'WalletConnected'`, so a `WalletConnected` store always exposes `walletOnly === true`. The two `WalletConnected` overloads disagreed about that: the default-Ethereum-connector one returned `ConnectionStore<..., 'WalletConnected', true>` while the custom-connector one returned `ConnectionStore<..., 'WalletConnected'>`, leaving the parameter at its `false` default. So `store.walletOnly` was typed `false` on a store that reports `true`, and the two overloads contradicted each other for no reason.

  Both now say `true`. Only the `walletOnly` property changes type: every other member of `ConnectionStore` ignores the `WalletOnly` parameter once `Target` is `'WalletConnected'`, so `connect`, `ensureConnected` and `isTargetStepReached` are unaffected. Code that read `store.walletOnly` on such a connection was reading a value the types described wrongly; code that compared it against `false` was already dead at runtime and now fails to compile, which is the point.

  `AnyConnectionStore` deliberately keeps its `ConnectionStore<..., 'WalletConnected', false>` member even though `createConnection` no longer produces one: the type is exported, and narrowing the union would break consumers that spelled that member out explicitly.

- 5f21172: Document and test the backend-free configuration: `targetStep: 'SignedIn'` with `walletOnly: true` and no `walletHost`.

  This capability already worked, but only the type surface implied it, so downstream apps had no way to tell an intended guarantee from an accident of how the overloads happen to be written. Nothing is added and no behaviour changes: the configuration is now a supported, tested, documented shape.

  It means: sign the user in and derive the local session signer, but offer only built-in (injected / EIP-6963) wallets as the owner, with no hosted email/social mechanisms and no backend of any kind. The wallet signs `originKeyMessage(origin)`, the signature is hashed into an entropy key, and the mnemonic derived from it produces the session account. No request leaves the page, and the derivation is reproducible, so a returning user recovers the same signer with no server to ask.

  The `walletHost?: string` on the `walletOnly: true` SignedIn overloads is a promise, not an accident. It is declared optional there while staying `walletHost: string` on the `walletOnly?: false` SignedIn overloads: a host is required exactly when a popup can be reached, and under `walletOnly` none can, since `connect()` defaults the mechanism to `{type: 'wallet'}` and the mechanism picker is never shown.

  - `test/wallet-only-no-host.test.ts` pins the runtime behaviour end-to-end against the real Ethereum connector and a real EIP-6963 announcement: construction with no host, reaching `WalletConnected` without ever entering `MechanismToChoose` or `PopupLaunched`, reaching `SignedIn` with a session signer whose address really is its private key's address, signing over the page's own origin, reproducible derivation, working auto-connect, and `window.open` never being called.
  - `test/types/wallet-only-no-host.types.ts` pins the type surface, including the negative case: making `walletHost` optional everywhere fails the check. It is compile-time only and runs via the new `pnpm test:types`, which `pnpm test` now also runs.
  - The README gains a "Supported connection shapes" section covering hosted sign-in, wallet-only sign-in with no backend, and plain `WalletConnected` side by side.

  It also documents a mistake this configuration makes easy to re-make: deciding whether an app can have a local signer by testing whether a `PUBLIC_WALLET_HOST`-style variable is set. That is wrong, because both wallet-only sign-in and `targetStep: 'WalletConnected'` run with no host and only the first has a signer. The correct test is `targetStep === 'SignedIn'`.

  `getSignatureForPublicKeyPublication()` was checked as the one method that sounded host-adjacent. It is not: on a wallet mechanism it asks the connected wallet to sign the publication message locally, so it is fully available in this configuration. Its real constraint, now documented, is the mechanism rather than the host: on popup mechanisms it can only return a signature the hosted sign-in already saved.

- 779ed5a: Stop `withTimeout` emitting an unhandled rejection (and leaking a timer) when the call it wraps fails.

  `withTimeout` attaches a side-effect handler to the promise it races, purely to cancel the pending timer once that promise settles. It passed only an `onFulfilled` callback:

  ```js
  promise.then((result) => {
  	/* clear the timer */
  });
  ```

  A `.then()` with no rejection handler creates a SECOND derived promise, and that one rejects with nobody listening. The caller's own error handling is irrelevant: it is attached to the promise returned by `Promise.race`, not to this derived branch. So every failing call routed through `withTimeout` emitted an unhandled rejection even when fully handled.

  `connect()` wraps `getChainId()` and `getAccounts()` in `withTimeout`, so this fired on completely ordinary outcomes: a locked wallet, a wallet that refuses to authorize accounts (EIP-1193 `4100`), a user declining a prompt (`4001`). The visible effects were console noise blaming the app for an error it had handled, a spurious failure in test runs that treat unhandled rejections as errors, and a hard crash under `--unhandled-rejections=strict`.

  The same missing handler leaked the timer on the rejection path: after a call failed, its timer stayed pending for the rest of the timeout (5s by default) instead of being cancelled.

  Both are fixed by handling both settle paths, since the branch only ever existed for its side effect. The value and the error are still propagated by the `Promise.race`, so timeout semantics are unchanged. `test/utils.test.ts` now pins the rejection is propagated unchanged, that no unhandled rejection is emitted (whether the caller awaits or catches, and also when the wrapped promise fails only after the timeout has already won), and that the timer is cleared on both paths.

## 0.2.0

### Minor Changes

- 7d71662: Add `storagePrefix` so several connections in one page keep separate persisted state.

  A page can legitimately run more than one connection: a player connection (hosted sign-in, `targetStep: 'SignedIn'`) plus a separate payment connection (`targetStep: 'WalletConnected'`, `autoConnect: false`) so whoever pays need not be the account the player signed in as. Until now both wrote the same two module-level keys, `__origin_account` and `__last_wallet`, in both `localStorage` and `sessionStorage`, so they silently overwrote and deleted each other's state: connecting the payment wallet made the player connection auto-reconnect as the payer on the next page load, `disconnect()` on either connection wiped the other's stored identity, and `cancel()` wiped the other's last-wallet hint.

  `storagePrefix` is available on every `createConnection` overload and namespaces both keys in both storages, so the effective keys are `${storagePrefix}__origin_account` and `${storagePrefix}__last_wallet`. It defaults to `''`, which keeps the keys byte-identical for existing single-connection apps: no migration, no lost sessions. `disconnect()` and `cancel()` now only clear their own connection's namespace, which falls out of the prefixing.

  What `doNotStoreLocally` covers is unchanged: it still gates saving the origin account and nothing else. `saveLastWallet` stays unconditional on purpose, since remembering the last wallet is wanted for every connection, including the payment one, and namespaced it no longer collides.

### Patch Changes

- e75e69a: Deduplicate EIP-6963 wallet announcements so several connections in one page are safe.

  EIP-6963 discovery is page-wide. Unless a `walletConnector` is passed in, each `createConnection` builds its own connector, which attaches an `eip6963:announceProvider` listener and dispatches `eip6963:requestProvider`. Two connections constructed close together overlap in that window: the second one's request makes every installed wallet announce itself again while the first is still listening, and the first appended the repeat. With exactly one wallet installed, `connection.wallets` ended up with two entries for the same `info.uuid`, which took the `wallets.length > 1` branch and stopped the flow at a `WalletToChoose` picker listing that wallet twice, with the entry button degraded from "Connect \<WalletName\>" to "Connect a Wallet".

  Announcements are now deduplicated on `info.uuid`, falling back to `info.rdns` for wallets that regenerate their uuid. This is done where the list is built in `@etherplay/connect`, so it holds for any connector, and also inside `createWalletFetcher` in `@etherplay/wallet-connector-ethereum`, so the connector never records the same wallet twice either. Creating any number of connections is safe by default, with no need to share an `EthereumWalletConnector` between them.

  Unchanged, and still a known limitation: the Ethereum connector stops listening for announcements 100 ms after construction, so a wallet that announces later is not listed.

- Updated dependencies [e75e69a]
  - @etherplay/wallet-connector-ethereum@0.0.12

## 0.1.4

### Patch Changes

- 3b80f88: Document and pin down the SSR / construction-inertness contract. `createConnection(...)` is now a tested, guaranteed property: it constructs in any environment (bare Node, no DOM) without throwing, touching `window`/`document`/`localStorage`/`sessionStorage`, scheduling timers, or doing network I/O, and off-browser the store rests at `{step: 'Idle', loading: true, wallets: []}` — identical to the browser's first render so hydration does not mismatch. Added a `node`-environment regression test (`test/ssr-inert.test.ts`) covering both `targetStep: 'WalletConnected'` and `targetStep: 'SignedIn'` configurations, and documented the contract (including that `loading: true` and the initial store shape are a hydration-visible breaking change, and that `provider.request(...)` intentionally performs a real RPC request off-browser) in the README. No runtime behaviour changed.

## 0.1.3

### Patch Changes

- 54f3d05: Reset the always-on provider wrapper when a connection attempt fails, so read-only RPC calls (eth_call, eth_blockNumber, etc.) fall back to the JSON-RPC endpoint instead of being routed through the failed wallet provider.

## 0.1.2

### Patch Changes

- d1ec11c: Distinguish EIP-1193 error codes (4100/4001) in connect failure and add clearError to store API

## 0.1.1

### Patch Changes

- 60a51f3: Fix a dead end after a rejected wallet prompt in wallet-only mode.

  In wallet-only mode (`walletOnly: true`, or `targetStep: 'WalletConnected'`) the mechanism picker is never shown, because `connect` always defaults the mechanism to `{type: 'wallet'}`. The wallet failure handlers still rested on `MechanismToChoose`, a step such an app has no reason to render, so a rejected wallet prompt left the user with nothing on screen and no way to retry or cancel. `ensureConnected` only ever initiated from `Idle`, so the next call neither prompted the wallet nor settled: it hung silently.

  Two changes:

  - A failed attempt now rests on the step that offers the user a real next decision: `MechanismToChoose` when the app is multi-mechanism, `WalletToChoose` when the app is wallet-only and several wallets are detected, and `Idle` when it is wallet-only with a single (or no) wallet. The `error` is kept in every case so the UI can explain the failure. This rule now covers all three wallet failure paths, which is also what makes them consistent with the auto-connect paths that already reset to `Idle`.
  - `ensureConnected` now also initiates from a picker step that still carries the `error` of a previous failed attempt, so a retry prompts again instead of waiting forever. It still refuses to initiate from a picker step without an error, since that means the user is mid-choice and connecting would hijack it. The new `{forceConnect: true}` option opts into initiating from a resting step regardless. Rejection on a fresh error is now checked before the return-to-`Idle` cancellation, so a wallet-only failure that rests on `Idle` still rejects with the real cause (and `code === 4001` for a user rejection) rather than a generic `Connection cancelled`.

  Downstream cleanup: the `MechanismToChoose`/`WalletToChoose` -> `connection.back('Idle')` workaround in `mandalas` (`web/src/lib/ui/purchaseFlow.ts`) can be deleted once this is released, and `_ensureConnected` reduced to `ensureConnected` plus a catch.

## 0.1.0

### Minor Changes

- ccb8bdc: Add the Same-Origin Callback Bridge (domain-redirect fallback) for the OAuth-redirection flow.

  When a popup-based OAuth login severs the `window.opener` relationship (due to COOP headers or cross-scheme redirects), the popup can no longer reach the parent via `postMessage` or a same-origin `BroadcastChannel`. This adds a robust, 100% client-side fallback: the popup redirects one final time to a static bridge page (`_etherplay_accounts.html`) served on the parent's own origin, which delivers the result via `window.opener.postMessage` (often re-established once same-origin) or `BroadcastChannel`.

  - `@etherplay/connect-core`: new zero-dependency Web Crypto helpers (ECDH P-256 + AES-GCM) used to encrypt the credential exchange that transits the URL hash fragment.
  - `@etherplay/connect`: new opt-in `domainRedirectBridge` config flag on `createConnection`. When enabled, the SDK generates an ephemeral ECDH keypair, threads its public key through the redirect chain, and decrypts the result on either transport (window `message` or `BroadcastChannel`). Delivery is opportunistic: the direct opener path is used when the link survives, the encrypted bridge only as a fallback.
  - `@etherplay/openfort`: the `domain-redirect-public-key` param is now carried through the Openfort `redirectTo` URL so it survives the full-page OAuth round-trip.

  Integrators opting in must host `_etherplay_accounts.html` at `/_etherplay_accounts.html` on their app's origin. When the bridge is disabled (the default), behavior is unchanged.

### Patch Changes

- d54e1d6: Fix `ensureConnected` never settling when a connection attempt fails.

  When the user rejected the wallet prompt (EIP-1193 code 4001), the store went `Idle -> WaitingForWalletConnection -> MechanismToChoose` with an `error` set. `ensureConnected` only rejected when the store returned to `Idle`, so the returned promise neither resolved nor rejected and every `await` on it hung forever, leaving downstream UI wedged with no error to react to.

  `ensureConnected` now rejects with a `ConnectionFailure` when an attempt ends without reaching the target step:

  - a fresh `error` appearing in the store (one that was not already there when `ensureConnected` was called) rejects with that error's `message`, and propagates the underlying wallet error as both `cause` and a convenience `code`, so callers can tell a user rejection (`code === 4001`) from a genuine failure,
  - an attempt that falls back to a resting step (`Idle`, `MechanismToChoose`, `WalletToChoose`) after having started rejects with `Connection cancelled`.

  Being at a resting step is never a failure by itself: `ensureConnected` is routinely called while the picker is showing (including with a stale error banner from a previous attempt), and those calls still wait for the user's choice and resolve normally.

  New export: `ConnectionFailure` (an `Error` subclass with `cause` and `code`).

  Downstream cleanup: the `_ensureConnected` workaround in `mandalas` (`web/src/lib/ui/purchaseFlow.ts`), which races `ensureConnected` against the store returning to a resting step, can be deleted once this is released; its call sites can simply catch the rejection. `template-onchain-app` awaits `ensureConnected` too and was exposed to the same hang.

- Updated dependencies [ccb8bdc]
  - @etherplay/connect-core@0.1.0

## 0.0.50

### Patch Changes

- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.11

## 0.0.49

### Patch Changes

- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.10

## 0.0.48

### Patch Changes

- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.9

## 0.0.47

### Patch Changes

- allow provide nodeURL different from chainInfo (for wallets)

## 0.0.46

### Patch Changes

- 46e8b4e: fixes

## 0.0.45

### Patch Changes

- useCurrentAccount

## 0.0.44

### Patch Changes

- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.8

## 0.0.43

### Patch Changes

- Updated dependencies [1b727a2]
  - @etherplay/wallet-connector-ethereum@0.0.7

## 0.0.42

### Patch Changes

- 331f862: implement tx/signature wallet request
- Updated dependencies [331f862]
  - @etherplay/wallet-connector-ethereum@0.0.6
  - @etherplay/wallet-connector@0.0.5

## 0.0.41

### Patch Changes

- 9e89c58: connect-core and remove alchemy dependencies of @etherplay/connect

## 0.0.40

### Patch Changes

- bumo

## 0.0.39

### Patch Changes

- 5dcb07c: unified account WalletConnected + SignedIn

## 0.0.38

### Patch Changes

- AnyConnectionStore

## 0.0.37

### Patch Changes

- walletOnly auto chose wallet type on connect

## 0.0.36

### Patch Changes

- better support for wallet-only connections

## 0.0.35

### Patch Changes

- allow to pass a provider instead of an http endpoint
- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.5
  - @etherplay/wallet-connector@0.0.4
  - @etherplay/alchemy@0.0.15

## 0.0.34

### Patch Changes

- support different origin
- Updated dependencies
  - @etherplay/alchemy@0.0.14

## 0.0.33

### Patch Changes

- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.4

## 0.0.32

### Patch Changes

- fix ChainInfo, make it readonly

## 0.0.31

### Patch Changes

- use viem chainInfo

## 0.0.30

### Patch Changes

- export UnderlyingEthereumProvider

## 0.0.29

### Patch Changes

- Updated dependencies
  - @etherplay/wallet-connector-ethereum@0.0.3
  - @etherplay/wallet-connector@0.0.3
  - @etherplay/alchemy@0.0.13

## 0.0.28

### Patch Changes

- support multiple blockchain wallet
- Updated dependencies
  - @etherplay/alchemy@0.0.12
  - @etherplay/wallet-connector@0.0.2
  - @etherplay/wallet-connector-ethereum@0.0.2

## 0.0.27

### Patch Changes

- debug pass through
- Updated dependencies
  - @etherplay/alchemy@0.0.11

## 0.0.26

### Patch Changes

- watch for lock + unlock

## 0.0.25

### Patch Changes

- alwaysUseCurrentAccount auto switch account

## 0.0.24

### Patch Changes

- keep updating accounts list

## 0.0.23

### Patch Changes

- cancel remove last wallet

## 0.0.22

### Patch Changes

- try catch some connection error

## 0.0.21

### Patch Changes

- handle timeout + signature rerequest

## 0.0.20

### Patch Changes

- update deps
- Updated dependencies
  - @etherplay/alchemy@0.0.10

## 0.0.19

### Patch Changes

- ensureConnect WalletConnected option type

## 0.0.18

### Patch Changes

- ensureConnected

## 0.0.17

### Patch Changes

- fix settings

## 0.0.16

### Patch Changes

- 40a0c5c: accounts list choice

## 0.0.15

### Patch Changes

- locked/disconnected

## 0.0.14

### Patch Changes

- save last wallet + disconnected support for metamask

## 0.0.13

### Patch Changes

- show invalid chain as long as we get wallet connected

## 0.0.12

### Patch Changes

- Updated dependencies
  - @etherplay/alchemy@0.0.9

## 0.0.11

### Patch Changes

- requestSignatureAutomaticallyIfPossible + unlock + better handling of web3 wallet + fixes

## 0.0.10

### Patch Changes

- provide a always on provider + allow switching chain on wallet provider
- Updated dependencies
  - @etherplay/alchemy@0.0.8

## 0.0.9

### Patch Changes

- add wallet provider + chainId
- Updated dependencies
  - @etherplay/alchemy@0.0.7
