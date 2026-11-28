---
'@etherplay/connect': minor
---

A wallet that does not answer in time now says so. The 5 s timeout on a wallet's `eth_chainId` and `eth_accounts` rejects with a new exported `WalletTimeoutError` (`name: 'TimeoutError'`, with `timeoutMs` and the `request` that timed out; its message is still `Promise timed out after 5000ms`), and a connection failure caused by it carries the new reason `wallet-unresponsive` instead of `failed` (a connect attempt's message becomes `The wallet did not answer in time.` instead of `failed to connect to wallet`; the timeout's own text stays on `cause`). An app can now tell "the wallet is busy, locked or waiting for the user, try again" from every other failure without matching words. The timeout itself is unchanged.

A minor, because `ConnectionFailureReason` gains a member: an exhaustive `switch` without a `default` stops compiling until it handles `wallet-unresponsive`.
