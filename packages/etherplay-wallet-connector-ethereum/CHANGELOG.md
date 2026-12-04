# @etherplay/wallet-connector-ethereum

## 0.5.0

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

## 0.4.0

### Minor Changes

- b2cd9ab: **`UnderlyingEthereumProvider` is a plain `CurriedRPC<Methods>` again**, on remote-procedure-call `^0.2.0`, whose request typing is eip-1193 0.7's, so it still fits `EIP1193CoreProvider` and `EIP1193WalletProvider` slots (the type test in `@etherplay/connect` pins it). The `EIP1193WalletProvider &` half added in wallet-connector-ethereum 0.3.0 / connect 0.16.0 is gone, and so is its cast.

  The `endpoint` of `createProvider` and the connector's `createAlwaysOnProvider` now takes a URL or any object with an async `request` (remote-procedure-call's `RequestEndpoint`), so any EIP-1193 provider works there whatever method table it is typed with.

  A minor because remote-procedure-call 0.2 removed the untyped `request({method: string, ...})` catch-all overload from `CurriedRPC`: a call to a method outside `Methods` through `connection.provider.request` now needs an extended table, eip-1193's `EIP1193GenericRequestProvider`, or the curried `provider.callUnknown<{params; result}>('method')(params)`, which resolves with a `Result` (`success` / `error`) instead of throwing. Every published package now ships a LICENSE file (MIT, as declared), which is why the other packages get a patch release.

### Patch Changes

- Updated dependencies [b2cd9ab]
  - @etherplay/wallet-connector@0.2.1

## 0.3.1

### Patch Changes

- 8c3972d: **`eth_signTypedData` is read as `[address, typedData]` again, not as the legacy V1 order.** 0.2.0 started reading the account of a pending `eth_signTypedData` request from its second parameter, following eip-1193 0.7's V1 typing. V1 is not what callers send, so with the usual `[address, typedData]` the announced request lost its account. This restores the 0.1.x behaviour. The legacy V1 shape is not supported.

## 0.3.0

### Minor Changes

- 0f80679: **`connection.provider` fits eip-1193 0.7 provider slots** (with the default provider type). `UnderlyingEthereumProvider`, the provider a connection and its wallets hand out, was remote-procedure-call's `CurriedRPC<Methods>` alone. remote-procedure-call types `request` without distributing a method whose table entry is a union (`eth_getBlockByNumber` with `false` or `true`, for example), which eip-1193 0.7 does, so that type was not assignable to any eip-1193 0.7 provider type: passing `connection.provider` to `@etherkit/tx-observer`'s `createTransactionObserver({provider})`, or to any other slot typed `EIP1193CoreProvider`, failed to compile. It is now `EIP1193WalletProvider & CurriedRPC<Methods>`, so it fits `EIP1193CoreProvider` and `EIP1193WalletProvider` slots (a type test pins that), and `request` resolves with eip-1193 0.7's result types first (for example `eth_getBlockByNumber` with `false` gives a block without transactions), while `call` and the other curried helpers are unchanged.

  A minor because the type is narrower where an app supplies one: a `WalletHandle` or `walletConnector` typed with a bare `CurriedRPC<Methods>` now needs the `UnderlyingEthereumProvider` type: build it with `new EthereumWalletProvider(windowProvider).underlyingProvider`, or, for an existing remote-procedure-call client you know answers like a wallet, assert it with `client as UnderlyingEthereumProvider`. The `endpoint` of `createProvider` still takes a URL or a bare `CurriedRPC<Methods>`. No runtime change.

## 0.2.0

### Minor Changes

- 4260f8d: **eip-1193 0.7, declared as a dependency.** `@etherplay/wallet-connector-ethereum` publishes types that import `eip-1193` (`EIP1193WindowWalletProvider`, `EIP1193ChainId`, `Methods`), but listed it only as a devDependency, so an app type-checked them against whichever eip-1193 its package manager happened to hoist, and broke as soon as something else (webevm 0.9, through `@eip-1193/over-port`) brought 0.7 in. It now depends on `eip-1193` `^0.7.3` directly. Apps can drop the `packageExtensions` entry they added for it.

  The types move to the eip-1193 0.7 model, which is why this is a minor:

  - `UnderlyingEthereumProvider` (re-exported by `@etherplay/connect`, and the default wallet provider type of `createConnection`) is still `CurriedRPC<Methods>`, but `Methods` is now eip-1193 0.7's browser-wallet surface. Request and result types follow 0.7. What a consumer is most likely to hit: `eth_signTypedData` (v1) is typed `[typedData, address]`, the reverse of what 0.6 said; `wallet_switchEthereumChain` and `wallet_addEthereumChain` resolve with `null`; `net_version` returns a decimal `string`; and the node-only and pre-merge methods (`eth_getProof`, `eth_syncing`, `eth_coinbase`, `net_listening`, `net_peerCount`, `eth_protocolVersion`, `eth_mining`, `eth_hashrate`, the uncle methods) are no longer in the table.
  - `EthereumWalletProvider`'s constructor takes eip-1193 0.7's `EIP1193WindowWalletProvider`.

  One runtime fix that follows from the corrected type: the account announced with a pending `eth_signTypedData` (v1) request is now read from its second parameter, where v1 puts it. It was read from the first, which holds the typed data, so the account was dropped.

## 0.1.1

### Patch Changes

- Updated dependencies [233304b]
  - @etherplay/wallet-connector@0.2.0

## 0.1.0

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

## 0.0.12

### Patch Changes

- e75e69a: Deduplicate EIP-6963 wallet announcements so several connections in one page are safe.

  EIP-6963 discovery is page-wide. Unless a `walletConnector` is passed in, each `createConnection` builds its own connector, which attaches an `eip6963:announceProvider` listener and dispatches `eip6963:requestProvider`. Two connections constructed close together overlap in that window: the second one's request makes every installed wallet announce itself again while the first is still listening, and the first appended the repeat. With exactly one wallet installed, `connection.wallets` ended up with two entries for the same `info.uuid`, which took the `wallets.length > 1` branch and stopped the flow at a `WalletToChoose` picker listing that wallet twice, with the entry button degraded from "Connect \<WalletName\>" to "Connect a Wallet".

  Announcements are now deduplicated on `info.uuid`, falling back to `info.rdns` for wallets that regenerate their uuid. This is done where the list is built in `@etherplay/connect`, so it holds for any connector, and also inside `createWalletFetcher` in `@etherplay/wallet-connector-ethereum`, so the connector never records the same wallet twice either. Creating any number of connections is safe by default, with no need to share an `EthereumWalletConnector` between them.

  Unchanged, and still a known limitation: the Ethereum connector stops listening for announcements 100 ms after construction, so a wallet that announces later is not listed.

## 0.0.11

### Patch Changes

- fix

## 0.0.10

### Patch Changes

- fix walletFetcher being a module level var that keep old conncetion

## 0.0.9

### Patch Changes

- stop listening eip6963 after 100ms

## 0.0.8

### Patch Changes

- assume if 693 events are emitted, then window.ethereum is not needed

## 0.0.7

### Patch Changes

- 1b727a2: support wallet that use window.ethereum but not ERC-6963

## 0.0.6

### Patch Changes

- 331f862: implement tx/signature wallet request
- Updated dependencies [331f862]
  - @etherplay/wallet-connector@0.0.5

## 0.0.5

### Patch Changes

- allow to pass a provider instead of an http endpoint
- Updated dependencies
  - @etherplay/wallet-connector@0.0.4

## 0.0.4

### Patch Changes

- global wallet fetcher

## 0.0.3

### Patch Changes

- wip: fuel connector
- Updated dependencies
  - @etherplay/wallet-connector@0.0.3

## 0.0.2

### Patch Changes

- support multiple blockchain wallet
- Updated dependencies
  - @etherplay/wallet-connector@0.0.2
