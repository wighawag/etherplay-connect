---
title: 'A chain switch the wallet accepted but never announced leaves wallet.invalidChainId true forever, and every later switch only flickers'
slug: an-accepted-switch-with-no-chainchanged-leaves-invalidchainid-stuck
type: observation
status: fixed
fixed: 2026-12-11, by having `switchWalletChain` read `eth_chainId` after a switch or add the wallet accepted and record it as `chainChanged` would (unless a `chainChanged` arrived while the read was out); pinned by `test/switch-chain-without-announcement.test.ts`
created: 2026-12-11
source: conquest-spike-4 (a jolly-roger demo descendant on @etherplay/connect 0.24.0), seen by the human on https://conquest-spike-4.vercel.app with MetaMask; written up in conquest-spike-4 `docs/spike-4/FINDINGS.md`, "A bug found in @etherplay/connect"
---

# An accepted switch with no chainChanged leaves invalidChainId stuck

MetaMask was on an unreachable custom network. After sign-in the app's "Switch network required" modal (open while `wallet.invalidChainId || wallet.switchingChain`) asked for Sepolia. The human accepted MetaMask's switch prompt, yet the modal stayed, and every later press of "Switch Network" only flickered ("Switching..." then back) with no prompt.

Cause, in `packages/etherplay-connect/src/index.ts` `switchWalletChain`: after `wallet.provider.switchChain(...)` resolved `null` it called `doneAsking()` and recorded nothing, on the premise that "the wallet announces `chainChanged`". That announcement never came: MetaMask's console showed its in-page session failing to restore ("Failed to connect to MetaMask"), and the previous network's RPC was dead. So `invalidChainId` stayed true, and each later switch was answered at once (the wallet was already on the chain), hence the flicker. The add path (`wallet_addEthereumChain`, then the MetaMask #47773 regrant) had the same premise.

Fix: after a switch or add the wallet accepted, `switchWalletChain` asks the wallet for `eth_chainId` and applies it through the same code `onChainChanged` uses. A `chainChanged` that arrives while that read is out is newer than its answer and wins; a read that fails is ignored (the switch itself succeeded, and the announcement may still come). The single exit and its error rules are unchanged.
