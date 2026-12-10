# Contract names in permission prompts (reverse ENS)

**Status**: proposed, not started.

## Goal

A permission prompt names the contract it grants authority at by its short address (`0x9d27...Bd3F`), with the full checksummed address and network one hover or tap away (`web/login/src/lib/ui/ContractAddress.svelte`). People recognise names, not hex, so where a contract has a VERIFIED ENS name, show it: `bleeps.eth` for `0x9d27527ada2cf29fbdab2973cfa243845a08bd3f`.

## What was checked (2026-12-10, mainnet, viem)

- `bleeps.eth` forward-resolves to `0x9d27527Ada2CF29fBDAB2973cfa243845a08Bd3F` (a contract).
- `getEnsName` on that address returns `null`: there is NO reverse record (primary name). A reverse lookup alone would show nothing for the example.

So the feature has two halves, and the second one is not code in this repo:

1. The popup does a reverse lookup and shows the name when it round-trips.
2. The contracts we want named have a primary name set. For a contract that is `Ownable` (or implements ENS's `ReverseClaimer`), its owner can set it through the Reverse Registrar (`setNameForAddr`). For Bleeps this is a one-off transaction by its owner.

## Rules (security, this is the screen a grant is decided on)

- **Verified or nothing.** Show a name only if the reverse record's name forward-resolves to the same address (viem's `getEnsName` through the Universal Resolver does this check). A reverse record alone is a claim anyone controlling the address can make about any name.
- **Never replace the address.** The name is added beside or above the short address; the popover still shows the full checksummed address and chain. A name is a convenience, the address is what the credential is bound to.
- **Never block the decision on it.** Render immediately with the address, fill the name in when it arrives, give up silently after a short timeout (about 2 s). No spinner that delays Allow.
- **The name's chain is not the contract's chain.** ENS lives on mainnet, with per-chain primary names since ENSIP-19. A contract on Base at the same address as a mainnet contract is NOT necessarily the same thing. For chain 1, use the mainnet primary name. For any other chain, query that chain's own reverse record (its ENSIP-19 `coinType`) and do NOT accept the ENSIP-19 default EVM record (`coinType` `0x80000000`) that chain-specific resolution falls back to: that default is a claim about the address on every chain, which is exactly the inference this rule forbids. Testnets and local chains (31337) show no name. Say in the popover which chain the name came from.

## Setup this needs

- **An RPC for name resolution** in the popup's configuration (`web/login/src/lib/config.ts`): an optional `ensRpcUrl` (mainnet, Universal Resolver). Absent: the feature is off and nothing changes.
- **Privacy:** that RPC learns which contracts this user is being asked to grant authority at. Prefer the deployment's own RPC over a public one, and document it in `web/README.md`.
- **CSP / connect-src**, if the host adds one later, must allow that RPC.
- **Caching:** in memory for the popup's lifetime is enough; a prompt shows one or two contracts.

## Optional alternative or complement

A curated, signed list of known contracts (name, icon, chain, address) shipped with the host config, like the `originAllowlist`. No RPC, no privacy leak, works for contracts that never set a primary name, but it is a list someone has to maintain. Could be the source of truth for our own games, with ENS for everything else.

## Done when

- A contract with a verified primary name on its chain shows the name in the prompt and in the popover, with the address still visible.
- An unverified, missing, slow or failing lookup shows exactly what the popup shows today.
- A test covers the round-trip rule: a reverse record whose forward resolution points elsewhere is not shown.
