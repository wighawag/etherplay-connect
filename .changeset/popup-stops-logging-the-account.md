---
'@etherplay/connect': patch
---

A hosted sign-in no longer prints the account to the console. The popup's message handler logged the whole `MessageEvent` it received from the wallet host, on every hosted sign-in, and that event carries the signed-in account: the origin signer's private key, the key set's private keys and, since 0.23.0, the data secret. Anything that reads a console could read them (browser extensions, error reporters that capture console output, a shared screen). The log is removed, and `test/popup-logs-no-secrets.test.ts` pins that no console method shows any of those secrets during a popup sign-in.
