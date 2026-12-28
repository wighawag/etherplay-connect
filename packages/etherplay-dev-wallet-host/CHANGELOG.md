# @etherplay/dev-wallet-host

## 0.5.1

### Patch Changes

- 086eabe: For a packaged app (`systemBrowser`), the wallet host offers its link for another browser of the device, and asks before it leaves for Google or Facebook. Ordinary popups are unchanged.

## 0.5.0

### Minor Changes

- 0702cf2: Packaged apps can run hosted sign-ins in the user's own browser: `createConnection({systemBrowser})`. The wallet host sends every answer, refusals and cancellations included, back encrypted through `_etherplay_accounts.html`, which must be updated in apps that use it. While the app waits, `PopupLaunched` has the page's address as `signInUrl`, for a "copy the link" button. An answer that arrives after the app was restarted still signs in.

## 0.4.5

### Patch Changes

- ed38b18: The wallet host refuses an OAuth callback for a sign-in that was not started in the same browser. `buildOAuthCallbackUrl` takes the `state` from the new `startOAuthState`, and a callback is checked with `isOAuthStateKnown`.

## 0.4.4

### Patch Changes

- 08e8cac: The wallet host refuses an `origin` parameter that is not exactly an http(s) origin (`webOrigin` in `@etherplay/connect-core`), and only its development build contains the `?eruda` debug loader.

## 0.4.3

### Patch Changes

- d66bf2e: The sign-in popup's header shows the Etherplay mark it already uses as its favicon, instead of the proposed Etherplay Connect mark from `branding/`, which Etherplay has not switched to.

## 0.4.2

### Patch Changes

- 2b893af: The sign-in popup is reskinned with shadcn-svelte (Tailwind v4, bits-ui), in the project's brand colours, light and dark following the OS. Screens you type into are laid out from the top, so on a phone the keyboard opens over empty space and the email field or the code no longer gets scrolled around. The code entry is now a single one-time-code input under six cells: pasting a code (including "123 456" or "123-456") fills it in one go, it is focused on arrival, and a "Paste code" button reads the clipboard where the browser allows it. The permission and access screens gain short titles; their security wording and the order of their buttons are unchanged.

  A contract in a permission prompt is underlined; hovering it (or tapping, on a phone) shows its full checksummed address, its network and chain id, and a copy button. When the site asking is not the account's own, the permission screen now names the account it is for.

## 0.4.1

### Patch Changes

- fcdc35d: **Fix: the email sign-in no longer spins forever on a browser with a stale session.** With an expired Openfort session in storage, `@openfort/openfort-js` 1.x throws a TypeError (not a `SessionError`) from `user.get()`, after clearing the session. The provider rethrew it, so the sign-in stopped before the code was sent, the popup kept its spinner and said nothing, and only a second attempt worked. Any failure to read the stored session now means "sign in afresh": the session is cleared and the code is sent. A failure to start the sign-in signs out, so trying again asks for a code; either that or a failure to send the code returns to the email form with the reason in the banner, instead of a spinner or a "code on its way" screen for a code that never left.

  **Fix: the consent page is readable in dark mode.** Its text was dark grey on the near-black page ("<origin> is asking for:" and the permission line); it now uses the dark scheme's colours, as the other screens do. The error banner is opaque, since at 0.9 opacity its white text fell below 4.5:1. A test checks WCAG AA contrast for the text colours the host's components set (placeholders aside), in both schemes, including the opacity of the rule and the nested rules around it.

## 0.4.0

### Minor Changes

- 3b84e37: Rebuilt on the `@etherplay/connect-core` that returns the account's data secret (`dataSecret`), as `@etherplay/connect` now requires: an account from an older build of this host is refused as out of date.

## 0.3.0

### Minor Changes

- 5b7c2b3: The prebuilt popup derives the key set from the origin entropy (`@etherplay/connect-core`'s `deriveOriginKeys`), as `@etherplay/connect` now requires: an account from an older build of this host is refused as out of date.

## 0.2.0

### Minor Changes

- c7c87af: Rebuilt on `@etherplay/connect-core` 0.8.0: the dev wallet host returns the account's key set (`keySet`, an Ed25519 signing key and an X25519 encryption key) and a publication signature over the message naming it. Required by `@etherplay/connect` 0.19.0, which refuses an account from an older host with "the wallet host is out of date".

## 0.1.2

### Patch Changes

- b2cd9ab: **`UnderlyingEthereumProvider` is a plain `CurriedRPC<Methods>` again**, on remote-procedure-call `^0.2.0`, whose request typing is eip-1193 0.7's, so it still fits `EIP1193CoreProvider` and `EIP1193WalletProvider` slots (the type test in `@etherplay/connect` pins it). The `EIP1193WalletProvider &` half added in wallet-connector-ethereum 0.3.0 / connect 0.16.0 is gone, and so is its cast.

  The `endpoint` of `createProvider` and the connector's `createAlwaysOnProvider` now takes a URL or any object with an async `request` (remote-procedure-call's `RequestEndpoint`), so any EIP-1193 provider works there whatever method table it is typed with.

  A minor because remote-procedure-call 0.2 removed the untyped `request({method: string, ...})` catch-all overload from `CurriedRPC`: a call to a method outside `Methods` through `connection.provider.request` now needs an extended table, eip-1193's `EIP1193GenericRequestProvider`, or the curried `provider.callUnknown<{params; result}>('method')(params)`, which resolves with a `Result` (`success` / `error`) instead of throwing. Every published package now ships a LICENSE file (MIT, as declared), which is why the other packages get a patch release.

## 0.1.1

### Patch Changes

- e1fade9: Say what the configuration document actually did, and stop a missing one looking like an error.

  `/config.json` is optional and the host asks for it on every popup, so an absent one put a 404 in
  the console of a correctly configured host: a red line meaning nothing is wrong, which is how real
  errors come to be ignored. The bundled server now answers an empty document for that one path when
  there is no file and no `--config`, and only for that path: anything else missing is still a 404,
  and a `config.json` in the served directory or behind `--config` still wins.

  That distinction has to exist on the other side too, or it would just move the confusion. The
  startup line now separates three states rather than two: no document, a document that is present
  and changes nothing, and a document that changed something, in which case it NAMES the fields it
  changed. Announcing an empty document as "configured by config.json" would have been read as
  confirmation by the one person who most needs to hear otherwise: the developer whose settings are
  being ignored because of a typo'd field name.

## 0.1.0

### Minor Changes

- 83b841a: New package: the sign-in host, prebuilt, for development and e2e.

  An adopter adds a dependency, gets a version pinned in their lockfile, and serves a directory. No
  build step, no publishable key, no sibling checkout, and no assumption that the etherplay-connect
  repo is present on the machine. `dev-wallet-host --port 50000` puts it on a port, and
  `--config ./wallet-host.config.json` hands it a runtime configuration document from the adopter's
  own project rather than from inside `node_modules`.

  It is the DEVELOPMENT build of `web/`, which is what makes every value in it injectable: it holds
  nothing worth protecting, and it is named so that nobody deploys it by accident. The host that
  holds real accounts is the other build of the same source, with its configuration baked in and no
  runtime document honoured.

  Signing in by mnemonic against it needs no key, no account and no network.
