# metamask-e2e

`@etherplay/connect`'s wallet flows against a REAL MetaMask extension and a local anvil node: connect, switch to a chain, add a chain, send, sign in, the refusals (4001), and a reload.

## Why this exists

Every other test in this repo answers for the wallet with a double, and a double answers what its author believed a wallet does. MetaMask is the wallet most users bring, it prompts for everything, and it regresses: since MetaMask 13.55.0 a network a connected site adds gets no accounts on it, so every transaction and signature there is refused with 4100 and no prompt ([MetaMask #47773](https://github.com/MetaMask/metamask-extension/issues/47773)). No double could have shown that, and `switchWalletChain` now works around it (see `regrantAccountsIfTheAddLostThem` in `packages/etherplay-connect/src/index.ts`). These tests are what says the workaround is needed, and what will say when it no longer is.

## Running it (automated)

Requirements: `anvil` on the PATH (Foundry), and Chromium for Playwright.

```sh
pnpm build:packages                                        # from the repo root: the app is built from each package's dist/
pnpm --filter @etherplay/metamask-e2e install:browsers     # once, downloads Chromium
pnpm --filter @etherplay/metamask-e2e test                 # headless, about 5 minutes
pnpm --filter @etherplay/metamask-e2e test:headed          # the same, with the browser and MetaMask visible
```

The first run downloads MetaMask (13.56.0 by default) into `$TMPDIR/dappwright`. Each test gets its own MetaMask (a fresh Chromium profile onboarded with anvil's test mnemonic, `test test ... junk`) and its own anvil with a fresh chain id, on a port in 8600-8699 (8545/8546 are left to other projects). Everything a test starts is stopped when it ends.

Knobs:

- `E2E_METAMASK_VERSION=13.55.0` runs another MetaMask release. dappwright pins a recommended one because its selectors track MetaMask's UI, so a release far from 13.56.0 may not be drivable (13.50.0 is not, headless).
- `E2E_WALLET_DEBUG=1` prints every MetaMask screen the tests answer, and the app's console errors.
- `-t "<name>"` after `test` runs one test, e.g. `pnpm --filter @etherplay/metamask-e2e test -t "can SEND"`.

It is not in CI (`test.yml` runs `./packages/*` and `./web`), like `tests/browser-import-smoke`: it downloads a wallet extension and a browser.

## Running it by hand, with your own MetaMask

```sh
pnpm build:packages
pnpm --filter @etherplay/metamask-e2e manual               # WalletConnected target
pnpm --filter @etherplay/metamask-e2e manual -- --signed-in  # walletOnly SignedIn target
```

It starts anvil on a chain id your MetaMask has never seen, serves the same app the tests drive, and prints the URL to open. Open it in the Chrome profile where your MetaMask is, on the same machine (the chain is on 127.0.0.1). Ctrl-C stops both.

For funds, import anvil's first account into MetaMask (the private key is printed; it is a public test key, never use it elsewhere), or send to your own account from it.

Then, with the page's buttons:

1. **Connect.** MetaMask asks to connect. The State panel shows `step: WalletConnected`, your account, and `invalidChainId: true` (MetaMask is on another chain).
2. **Switch to the dev chain.** MetaMask asks to ADD the network ("A site is suggesting additional network details"), then to switch to it, and then, with an affected MetaMask (13.55.0 or later, until #47773 is fixed), shows its CONNECT screen once more: that third prompt is the workaround, and the State panel shows `switchingChain: "grantingAccounts"` while it is up. Afterwards `invalidChainId: false`.
3. **Send 1 wei to yourself.** MetaMask asks to confirm the transaction, and Last result shows its hash. Without the workaround (an `@etherplay/connect` before this fix, or refusing the third prompt in step 2) this fails at once with `code: 4100`, no prompt: that is #47773.
4. Refusals: reject any prompt instead. A refused connect shows `error.reason: "wallet-rejected"`; a refused add, switch or re-grant shows no error and leaves things as they were; a refused send answers `code: 4001`.
5. Reload the page: the connection comes back without a prompt.

To repeat step 2 on a NEW chain, restart `manual` (a new chain id). Delete the old networks in MetaMask now and then.

## Reading a failure

- `still waiting after 60000ms; requests answered: 0`: MetaMask never showed the request. MetaMask does not open its popup for a page behind one of its own tabs, which is why the harness brings the app to the front after every dappwright UI action.
- The add-chain tests failing on `connect this website` while the sends pass: MetaMask fixed #47773. Check with `E2E_METAMASK_VERSION`, then remove the workaround (its doc comment lists what) and those lines.
- A dappwright error about a selector: MetaMask's UI moved. Move `METAMASK_VERSION` (`src/metamask.ts`) and dappwright together.
