---
title: 'Remember hosted accounts within a tab, and let the popup say who signed in'
slug: remember-hosted-accounts-and-say-who-signed-in
type: idea
status: incubating
created: 2026-12-14
source: the maintainer's decision after `rememberSignedInAccounts` shipped wallet-only (commit 4e415bb), relayed by jolly-roger/dismiss-seam, plus a read of packages/etherplay-connect/src/index.ts at that commit
---

# Remember hosted accounts within a tab, and let the popup say who signed in

## Where this comes from

`rememberSignedInAccounts` (createConnection, default off) keeps the wallet accounts signed in during a tab's life in memory, so coming back to one needs no signature and no confirm step. It covers wallet sign-ins only. Hosted sign-ins (email, social, mnemonic) were left out as a scoping choice, not because they cannot be restored. This note records what including them would take, and a related change to the popup the maintainer wants regardless.

## Why hosted accounts were left out

Restoring a hosted account without the popup is technically easy. The popup returns a self-contained OriginAccount: signer private key, key set, data secret, publication signature, the delegations it minted in advance (`savedDelegations`) and the permission outcomes. After sign-in the host is never contacted again, which is why delegations are minted in advance. The auto-connect path already restores a stored hosted account on load with no popup (it checks `isCurrentOriginAccount` and publishes `SignedIn` from the stored object). So a remembered hosted account would bring everything back with it, as of the moment it signed in: expired delegations stay expired, and a permission the app declares later was never granted (that still needs the popup).

What is missing is not the restore, it is knowing which account the user means and when:

- **Identity.** With no wallet, nothing announces an address. A mnemonic request carries the mnemonic and index in its type, but @etherplay/connect does not forward them to the popup today (it sends `type=mnemonic` only, pinned by `test/popup-url.test.ts`), so nothing links them to the account that comes back. An email request names the account only when the app passes the address (it is optional, and the user often types it in the popup). An oauth request names only the provider, not which Google (or other) account. For those, only the popup can say who is signing in.
- **Trigger.** A wallet sign-in is followed back when the wallet announces `accountsChanged`. A hosted account has no such event: going back to one would have to be something the app asks for.

## Options for remembering hosted accounts

**(a) A remembered-accounts list plus "sign in as this account" (preferred).** The connection exposes the accounts it remembers in this tab (address, mechanism, whatever display information it has), and a call that signs one of them in by address from memory. The app shows them in its picker ("recently used accounts"). Cost: new public API in @etherplay/connect, and UI in each app that wants it (jolly-roger first). It works for every mechanism, oauth included, because the user picks the account rather than the library guessing it.

**(b) Matching rules inside `connect`.** `connect({type: 'mnemonic', mnemonic, index})` and `connect({type: 'email', email})` would restore a remembered account with the same mnemonic and index, or the same email, instead of opening the popup. Cost: no new API, but it only works for email with the address given and for mnemonic once the library forwards the mnemonic and index (or the popup reports them back), never for oauth, and it puts per-mechanism identity rules inside `connect`. Guessing an oauth account without the popup would be wrong too easily, so it must not be attempted.

Risks common to both:

- Hosted signer keys, data secrets and pre-minted delegations stay in memory after a Cancel, as they now do for wallet accounts with the option on.
- A restore skips the host's check (the email code, the oauth login). Within the same tab that is equivalent to the user never having left, but it should be stated in the docs.
- Permissions and delegations come back as they were, not granted afresh.

## The popup could say who signed in (wanted regardless of the above)

Independently of any cache, the popup could return more about who signed in: the email address used, the account id for a social login (the provider's subject id), and so on. That is the piece that would let a hosted account be identified, and so remembered or matched, without the popup. It would also let an app show "signed in as alice@example.com" instead of only an address. It is useful on its own and is a prerequisite for doing option (b) properly, and it makes option (a)'s list readable.

## Privacy: share that information only when asked

One original design idea was that such information is provided only if requested. Today an app may pass an email to the popup (`connect({type: 'email', email})` puts it in the popup URL as a prefill), and nothing says whether the app is entitled to know it. The design could make identifying information an explicit request: the popup refuses to return it (or to accept it as input) unless the app asked for it, and the user can see that it is being shared, like the sign-in systems that let a user log in without sharing their real email (a relay or private address).

In most cases sharing is probably fine, so this need not be strict per call. A reasonable shape: a global option on the connection (or on the wallet host) deciding whether identifying information is provided, possibly with a whitelist of origins allowed to receive it. The open questions are where the switch lives (app setting, host setting, user consent in the popup, or a combination), what "identifying information" covers (email, social account id, display name), and whether passing an email into the popup should become an error unless that sharing is allowed.

## If this is picked up

Decide between (a) and (b) first (the maintainer leans to (a)), then the popup's "who signed in" fields and their privacy switch, since (a) is much better with them and (b) depends on them. The wallet-side design in `rememberSignedInAccounts` (memory only, forgotten on `disconnect()`, stored only by the sign-in's own choice or its original one) is the template for how hosted entries should be kept and forgotten.
