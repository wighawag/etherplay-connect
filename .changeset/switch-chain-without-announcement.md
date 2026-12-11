---
'@etherplay/connect': patch
---

`switchWalletChain` now asks the wallet which chain it is on after a switch or add it accepted, and records it as `chainChanged` would. A wallet that accepted the switch without announcing it (a MetaMask whose in-page session failed to restore) used to leave `wallet.invalidChainId` true for good, so a "switch network" prompt stayed up and every later switch only flickered. A `chainChanged` that arrives while that read is out still wins.
