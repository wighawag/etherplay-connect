---
title: 'Let the user copy the sign-in link into a browser of their choice'
slug: copy-the-sign-in-link-to-another-browser
type: idea
status: incubating
created: 2026-12-28
source: the maintainer, while trying `systemBrowser` on Android, for a wallet extension that is not in the default browser and for a mobile wallet's built-in browser
---

# Let the user copy the sign-in link into a browser of their choice

## The idea

A packaged app opens the wallet host in the user's DEFAULT browser. Their wallet may be elsewhere: an extension in another browser, or a mobile wallet's built-in one. Beside "open my browser", offer "copy the link".

## On the same device it needs no manual return

The link already says where the answer goes, and both ways back are properties of the device, not of the browser. Tried on 2026-12-28: a link taken from the app and opened in Chrome, with Firefox the default, signed the app in through the app link. Loopback works from any browser of the machine for the same reason.

What is missing is small: `systemBrowser` hands the URL to `open` only, so the connection would expose it (on the `PopupLaunched` state, for instance) and the app would show a copy button beside Cancel. Not tried: a wallet's built-in browser. Some keep every https address to themselves and may ignore the `intent:` link of the bridge page's button too.

## Returning by hand, for another device or a browser that cannot open the app

The bridge page would show the encrypted answer as text to copy, and the app a field to paste it in. It is about a kilobyte or two: fine to paste on one device, too long to type, so between devices it needs a QR code or a relay.

**It gives up the protection the redirect has.** The answer goes to the origin that is named, which is what makes it safe that anybody can make such a link. With text, the USER carries it, and can be talked into carrying it to somebody else: "sign in here and send me the code" yields the account, because the link holds the attacker's key and names a real game. The encryption does not help, and neither does a matching number on both screens, which the attacker can show too. This is the known weakness of device-code sign-ins.

So, if it is built: only as a fallback after the automatic return failed, never offered first; with the screen saying whose app it is for and that nobody will ever ask for the text; and preferably returning something of less value than the account, such as a delegation for a key the app made, limited to one contract, expiring and revocable.

## Suggested order

Expose the link and a copy button. Try wallets' built-in browsers once the host has a wallet mechanism (see `browser-wallets-through-the-host-for-packaged-apps.md`), since before that such a browser adds nothing. Consider the manual return only if they turn out not to open the app.
