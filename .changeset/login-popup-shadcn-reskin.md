---
'@etherplay/dev-wallet-host': patch
---

The sign-in popup is reskinned with shadcn-svelte (Tailwind v4, bits-ui), in the project's brand colours, light and dark following the OS. Screens you type into are laid out from the top, so on a phone the keyboard opens over empty space and the email field or the code no longer gets scrolled around. The code entry is now a single one-time-code input under six cells: pasting a code (including "123 456" or "123-456") fills it in one go, it is focused on arrival, and a "Paste code" button reads the clipboard where the browser allows it. The permission and access screens gain short titles; their security wording and the order of their buttons are unchanged.

A contract in a permission prompt is underlined; hovering it (or tapping, on a phone) shows its full checksummed address, its network and chain id, and a copy button. When the site asking is not the account's own, the permission screen now names the account it is for.
