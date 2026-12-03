---
title: 'The Openfort sign-in logs the account root secret and the exported embedded private key to the console'
slug: openfort-generatekey-logs-root-secret
type: observation
status: fixed
created: 2026-12-03
fixed: 2026-12-03, `generateKey` asks for one signature and logs nothing; the OTP step no longer logs the login response (session token). Changeset `openfort-stops-logging-secrets` (patch).
source: read while checking whether the hosted path has a post-quantum root (`plans/post-quantum-readiness.md`)
note: filed beside `work/notes/observations`, which is a FILE in this repo, as the earlier notes here were.
---

# The Openfort sign-in logs the account root secret and the exported private key

`packages/etherplay-openfort/src/index.ts`, `generateKey`. Present since `6ea42a1` ("connect"), so in every released version (`git log -S exportPrivateKey`):

```ts
const signature = await openfortInstance.embeddedWallet.signMessage(message);
const signatureUsingMessageHash = await openfortInstance.embeddedWallet.signMessage(message, {hashMessage: true});
console.log({
	signature,
	signatureUsingMessageHash,
	privateKey: await openfortInstance.embeddedWallet.exportPrivateKey(),
});
return fromSignatureToKey(signature as `0x${string}`);
```

Why it matters:

- `signature` is the account's root: `fromSignatureToKey(signature)` is the entropy every key of the account (account key, every origin signer, every key set) is derived from. Anything that captures console output (error-reporting breadcrumbs, a browser extension, a shared screen, devtools left open) captures the whole account.
- `exportPrivateKey()` reconstructs and returns the embedded wallet's private key OUTSIDE the iframe, which is the one thing Openfort's design (key only ever reconstructed in the iframe, then discarded) exists to prevent, and logs it too.
- The second `signMessage` call is redundant (`hashMessage` defaults to `true` in `openfort-js`, so it produces the same signature) and costs a second reconstruction.

Looks like debugging left in. Remedy: delete the `console.log`, the `exportPrivateKey()` call and the second signature. Check whether any deployed build of `web/login` shipped with it, since a user whose console was captured would need a new account, not a rotation (it is the root, the `localKeyMessage` case in `plans/signer-rotation-and-kill-switch.md`).
