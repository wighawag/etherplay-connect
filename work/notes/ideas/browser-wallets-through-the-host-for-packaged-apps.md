---
title: 'Let a packaged app use a browser wallet (MetaMask and similar) through the wallet host'
slug: browser-wallets-through-the-host-for-packaged-apps
type: idea
status: incubating
created: 2026-12-28
source: the maintainer's decision while prototyping `systemBrowser` (branch feat/system-browser-sign-in), hosted accounts first, browser wallets wanted later and explicitly not now
---

# Let a packaged app use a browser wallet through the wallet host

## Where this comes from

An app packaged in a WebView (pagurus) has no browser extensions, so `eip6963:requestProvider` finds nothing. `createConnection({systemBrowser})` solves this for the hosted mechanisms only (email, oauth, mnemonic): the wallet host opens in the user's own browser and its answer comes back encrypted through `_etherplay_accounts.html`. In that browser the user's extensions ARE available, but the host never looks for them, because a website reaches a wallet directly and has no need of the host for it.

The maintainer wants wallets supported in packaged apps, prefers this to WalletConnect, and decided to leave it out of the first version.

## What it would take

**1. Sign in with a wallet (one trip to the browser).** The host gets a `wallet` mechanism: discover the wallets in its page, let the user pick one, ask for the origin signature, derive the account as `requestSignature` does today, and return it as it returns any other. `connect({type: 'wallet'})` would go to the browser when `systemBrowser` is set.

- The wallet shows the HOST's domain, while the message names the signing origin. Wallets that check the domain against a sign-in message may warn. To be tested before anything else, since it could rule this out.
- The signature is the account's root for that origin, so the host's page sees it. The hosted mechanisms already place that trust in the host; a wallet user on a website does not today, and this should be said on the screen.
- After sign-in the app holds a local signer, so an app that acts through delegation needs nothing further.

**2. Ask the wallet for something later (one trip per request).** A transaction or signature the local signer cannot make: open the host with the request, show it, have the wallet approve it, return the hash or signature. This suits rare requests (a deposit, registering a delegate). It does not suit an app that sends every transaction from the wallet.

- The request must reach the host without being readable or alterable on the way, and the host must show who is asking, by the same rules as `resolveAccess`.
- The wallet may be on another account or chain by then. The app cannot see its events between trips, so `wallet.status`, `accountChanged` and `invalidChainId` have no live equivalent. A wallet reached this way probably needs its own state rather than pretending to be a connected one.

## Limits

- Most mobile browsers have no extensions, so on Android this mostly helps users whose default browser has a wallet. A wallet's own in-app browser would be a separate route.
- The app cannot tell that the user closed the tab, as with every `systemBrowser` attempt.

## Suggested order

Test how wallets react to the host's domain, then 1, then 2 only if an app needs it.
