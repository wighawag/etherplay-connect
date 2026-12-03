---
'@etherplay/openfort': patch
---

**Hosted sign-in no longer logs the account's secrets to the console.** `generateKey` logged the signature every key of the account is derived from, and called `exportPrivateKey()` and logged the embedded wallet's private key too, which also rebuilt that key outside Openfort's iframe. It now asks for the one signature it needs and logs nothing. The email OTP step no longer logs Openfort's login response, which carried the session token and the user's profile. Present since the first release: an account whose browser console output was captured anywhere (error reporting, an extension, a shared screen) should be treated as exposed and replaced, since what leaked is its root, not a rotatable key.
