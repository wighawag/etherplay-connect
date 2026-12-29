---
title: 'Let an app give the sign-in page its look'
slug: let-an-app-give-the-sign-in-page-its-look
type: idea
status: incubating
created: 2026-12-29
source: the maintainer, after a game styled every dialog of its own and the sign-in popup was the only part left that looked like another product; plus a read of web/login and packages/etherplay-connect/src/index.ts at ef85a9e
---

# Let an app give the sign-in page its look

Not to be built now: the maintainer wants it, and wants it left for later.

## What it is for

An app can style all of its own side of a sign-in (the chooser, "please wait", the errors). The page that opens for the email code or for "continue with Google" is the host's, with one look for every app. In a game with strong art, that is where a player seems to leave the game. The page should be able to take some of the app's look.

The provider's own page (Google's) is out of reach and stays as it is.

## What is there today

- All of the page's colours are tokens in one file, `web/login/src/app.css` ("the one place a reskin should have to touch"), and `web/test/contrast.test.ts` holds each pair of them to 4.5:1.
- It follows the OS between light and dark, with no choice of its own.
- The app speaks to it through the popup's URL (`popupURL.searchParams`, `packages/etherplay-connect/src/index.ts`). There is no parameter for a look.
- The production host bakes its configuration in and applies nothing it fetches (`web/login/src/lib/config.ts`).

## Options

**(a) A few colours in the URL (preferred).** `createConnection` takes an optional `theme`, sent as parameters: background, text, button, text on the button, a corner radius from a short list, and light or dark. The host derives the other tokens. Any app can use it with no release of the host, and nothing is fetched.

**(b) Themes built into the host, by origin.** A table like `ORIGIN_ALLOWLIST`, which could also hold a logo and a font, since the host would serve them itself. Every change ships the host, so it suits our own games and not other people's.

**(c) A stylesheet from the app.** No. CSS can hide or cover what the page says, and that is what a user decides on.

(a) and (b) can live together: a listed origin gets the fuller theme.

## What must hold

- **The page still says whose it is.** A look is not proof of anything: any site can ask for any colours, a well-known app's included. The requesting origin and the Etherplay mark stay visible, and are not themed.
- **Permission screens keep the host's look** (`Permissions.svelte`), or at least their warnings do. A user who approves something should recognise who is asking them.
- **Colours are parsed, never pasted.** Accept `#rrggbb` only and set each as a custom property, so that a value cannot carry other CSS.
- **It stays readable.** Check the contrast at runtime with the same 4.5:1 rule, and drop the whole theme when a pair fails: half a theme is worse than none.
- **No images or fonts from the app's site.** Fonts are self-hosted so that no third party learns of a sign-in, and a logo from a URL would undo that. With (a) there is no logo.
- **The theme survives the trip to the provider and back**, where the page redirects, or the look would change halfway.

## Open questions

- Does the name of the app belong in this too ("Sign in to play X")? It says more to a player than an origin does, but it is as easy to fake as a colour, so it could only stand beside the origin.
- Should an app that sends one set of colours get them in both light and dark, or send two?
