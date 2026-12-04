---
'@etherplay/connect': minor
'@etherplay/wallet-connector': minor
'@etherplay/wallet-connector-ethereum': minor
---

`switchWalletChain` works around MetaMask #47773 (https://github.com/MetaMask/metamask-extension/issues/47773, a regression since MetaMask 13.55.0): a network a connected site adds with `wallet_addEthereumChain` gets no accounts in the site's permission for it, so every transaction and signature there was refused at once with 4100 and no prompt, while `eth_accounts` and `wallet_getPermissions` still listed the account. A dev chain with a fresh id is such a network on every fresh start.

After a successful add, and only for a wallet that announced itself as MetaMask over EIP-6963 (rdns `io.metamask` or `io.metamask.flask`; a bare `window.ethereum` is never probed, since many wallets set `isMetaMask`), the connection asks the wallet WITHOUT a prompt whether its account is refused on the new chain (a transaction that cannot be sent, whose answer is 4100 or "invalid address"), and only then asks the user to connect again (`wallet_requestPermissions` for `eth_accounts`, MetaMask's connect screen). Once MetaMask is fixed the check finds the account and nothing is asked. Other wallets are never probed.

- `@etherplay/connect`: `wallet.switchingChain` has a new value, `'grantingAccounts'`, published while that connect screen is up; word it as "allow this site to use your account on this network". Keep a `default` branch if you switch on it. It is published after the switch, when `invalidChainId` is already `false`, so render it on its own. A refusal is a refusal like the add's and the switch's: no error, the chain stays added, and sends there keep failing with 4100; the user then has to disconnect the site in MetaMask and connect again (the README's "MetaMask #47773" section). A failure is reported as `Could not get your account on chain ... after adding it`.
- `@etherplay/wallet-connector`: `WalletProvider` has two OPTIONAL methods for it, `accountRefusedOnCurrentChain(account)` and `requestAccountsPermission()`. A provider without them is never asked.
- `@etherplay/wallet-connector-ethereum`: `EthereumWalletProvider` implements both.

The workaround is to be removed once MetaMask ships a fix; `tests/metamask-e2e` (new: the library's wallet flows against a real MetaMask driven by dappwright, and an anvil node) says when it is no longer needed.
