import {entropyToMnemonic, mnemonicToSeedSync} from '@scure/bip39';
import {hexToBytes, bytesToHex} from '@noble/hashes/utils';
import {wordlist} from '@scure/bip39/wordlists/english';
import {HDKey} from '@scure/bip32';
import {keccak_256} from '@noble/hashes/sha3';
import {hkdf} from '@noble/hashes/hkdf';
import {sha256} from '@noble/hashes/sha2';
import {secp256k1} from '@noble/curves/secp256k1';
import {delegationMessage} from '@etherplay/delegation';
import {deriveKeySet, originPublicKeyPublicationMessage} from 'delegated-identity';
import type {AccountGenerator} from '@etherplay/wallet-connector';
import type {AuthMechanism, EtherplayAccount, OriginAccount, PermissionOutcome, SavedDelegation} from './types.js';

export function originKeyMessage(orig: string): string {
	return `Origin: ${orig}\n\nIMPORTANT: Only sign on trusted websites.\n\nThis grants access to your private session account.\n\nVerify before proceeding.`;
}
export function localKeyMessage(): string {
	return 'DO NOT ACCEPT THIS SIGNATURE REQUEST! This used by Etherplay Wallet to generate your seed phrase.';
}
// The origin-key publication message is NOT defined here any more. It is the ownership proof that
// other services (missiv, the push notification server, the trigger service) verify, so it lives in
// delegated-identity next to the verifier, as the one copy of it in the ecosystem: a second copy
// could drift and silently invalidate every signature hosted accounts saved over it. Its bytes are
// still pinned in this package's tests. Re-exported so existing imports keep working, with the key
// set it names: an Ed25519 signing key and an X25519 encryption key derived from the origin entropy
// (`deriveOriginKeys`).
export {originPublicKeyPublicationMessage, deriveKeySet, type KeySet} from 'delegated-identity';
// The delegation message is NOT defined here any more. It is consensus between three
// implementations - the verifying contract, this one, and any third-party wallet - so it lives in
// @etherplay/delegation next to the Solidity that verifies it and the vectors that pin the two
// together, where a change to either side fails a test instead of silently invalidating every
// signature ever generated. Re-exported so callers have one import for the whole feature.
export {delegationMessage, delegationDigest, DELEGATION_ABI, type DelegationTerms} from '@etherplay/delegation';

export function fromEntropyKeyToMnemonic(entropyKey: `0x${string}`): string {
	return entropyToMnemonic(hexToBytes(entropyKey.slice(2)), wordlist);
}

export function fromSignatureToKey(signature: `0x${string}`): `0x${string}` {
	const hash = keccak_256(hexToBytes(signature.slice(2)));
	return `0x${bytesToHex(hash)}`;
}

export function fromMnemonicToHDKey(mnemonic: string, index: number): HDKey {
	const seed = mnemonicToSeedSync(mnemonic);
	const hd = HDKey.fromMasterSeed(seed);
	return hd.derive(`m/44'/60'/0'/0/${index}`);
}

/**
 * The HKDF label of the data secret. PERMANENT: another label is another secret, so every key an app
 * derived from the old one is gone, and with it whatever those keys owned or encrypted (for a waxdb
 * record, its owner). Pinned in this package's tests.
 */
export const ORIGIN_DATA_SECRET_LABEL = 'etherplay-connect origin data secret';

/**
 * The data secret of an origin account: 32 bytes an app uses as the ROOT of the keys that own and
 * encrypt this account's data in that app (a synced store, an encrypted backup).
 *
 * HKDF-SHA256 of the origin entropy (`originKey`, the hash of the account's signature over
 * `originKeyMessage(origin)`) with an empty salt, under its own label: the shape of
 * `delegated-identity`'s `deriveKeySet`, so it is a sibling of the signer and of the key set. None of
 * the three gives another, and none gives the entropy.
 *
 * NOT A KEY. An app derives one key per purpose from it, under labels of its own (HKDF again), and
 * never signs or encrypts with it directly: that is what keeps two uses in one app independent of
 * each other.
 *
 * The input is the origin ENTROPY, never `signer.privateKey` (its public key is public, so whatever
 * is derived from it falls with it, see `deriveOriginKeys`) and never a key-set key (those sign and
 * decrypt for other services). Apps do not call this: the entropy is not kept, so the value to use is
 * `account.dataSecret`. Exported for the two sign-in paths, and for whoever checks the derivation.
 */
export function deriveDataSecret(originKey: `0x${string}`): `0x${string}` {
	const ikm = hexToBytes(originKey.slice(2));
	if (ikm.length !== 32) {
		throw new Error('the origin entropy must be 32 bytes');
	}
	return `0x${bytesToHex(hkdf(sha256, ikm, new Uint8Array(0), ORIGIN_DATA_SECRET_LABEL, 32))}`;
}

/**
 * What one account holds at one origin, from the account's signature over `originKeyMessage(origin)`:
 * the origin signer (the on-chain delegate of `savedDelegations`), beside it the key set
 * (Ed25519 to sign, X25519 to be encrypted to) that missiv, the push notification server and the
 * trigger service check, and beside those the data secret, the root an app derives the keys of this
 * account's data from (`deriveDataSecret`).
 *
 * THE derivation, written once, and used by both paths that sign in: the wallet host's
 * `deriveOriginAccount` and `@etherplay/connect`'s wallet path. That is what keeps a hosted account
 * portable: its mnemonic imported into a wallet signs `originKeyMessage(origin)` with the same key
 * into the same (deterministic, RFC 6979) signature, so it lands here with the same input and gets
 * the same signer, the same key set and the same data secret.
 *
 * All three come from the origin ENTROPY (`originKey`), never one from another. In particular the key
 * set and the data secret are NOT derived from the signer's private key: the signer sends
 * transactions and signs delegations, so its public key is public, and once a quantum computer exists
 * anything derived from its private key is derivable by whoever recovers that key from the public
 * one. From the entropy, they fall only with the root itself, which is what a post-quantum root will
 * fix (see `plans/post-quantum-readiness.md`). Today, with an ECDSA root, all are equally exposed.
 *
 * Because all three follow the entropy, all three change together when it does: the next
 * `keyVersion`, another operator of a Safe, a post-quantum root (`plans/origin-data-secret.md`).
 *
 * `originKey` is not returned: it reconstructs every key this origin could ever derive, and what
 * this returns gets persisted. See `OriginAccount['signer']`.
 */
export function deriveOriginKeys(originKeySignature: `0x${string}`, accountGenerator: AccountGenerator) {
	const originKey = fromSignatureToKey(originKeySignature);
	const originAccount = accountGenerator.fromMnemonicToAccount(fromEntropyKeyToMnemonic(originKey), 0);
	const keySet = deriveKeySet(originKey);
	const dataSecret = deriveDataSecret(originKey);
	return {originAccount, keySet, dataSecret};
}

export function deriveEtherplayAccount(
	key: `0x${string}`,
	mechanism: AuthMechanism,
	accountGenerator: AccountGenerator,
): EtherplayAccount {
	const mnemonic = fromEntropyKeyToMnemonic(key);
	return {
		localAccount: {
			address: accountGenerator.fromMnemonicToAccount(mnemonic, 0).address,
			index: 0,
			key,
		},
		signer: {
			mechanismUsed: mechanism,
		},
		accountType: accountGenerator.type,
	};
}

/**
 * Derive the origin account, and mint the credentials that were granted along with it.
 *
 * `delegations` is what to sign, one per (chainId, contract) the host resolved as granted. Nothing
 * is signed for anything absent from it: a credential nobody approved must not exist, and this is
 * the only place that decides what does.
 */
export async function deriveOriginAccount(
	origin: string,
	account: EtherplayAccount,
	accountGenerator: AccountGenerator,
	granted?: {
		delegations?: {chainId: number; contract: `0x${string}`; deadline: number}[];
		permissions?: PermissionOutcome[];
	},
): Promise<OriginAccount> {
	const accountMnemonic = fromEntropyKeyToMnemonic(account.localAccount.key);
	const accountObject = accountGenerator.fromMnemonicToAccount(accountMnemonic, account.localAccount.index);

	const originKeySignature = await accountGenerator.signTextMessage(originKeyMessage(origin), accountObject.privateKey);

	const {originAccount, keySet, dataSecret} = deriveOriginKeys(originKeySignature, accountGenerator);

	// The publication names the key set, not the signer's secp256k1 key.
	const savedPublicKeyPublicationSignature = await accountGenerator.signTextMessage(
		originPublicKeyPublicationMessage(origin, keySet),
		accountObject.privateKey,
	);

	// Pre-generated because a hosted account holds its key at the wallet host and exposes no live
	// arbitrary-signing capability: sign-in is the only moment these can be produced. One per
	// (chainId, contract), because that pair is the whole extent of what each one authorizes, and
	// each carries the deadline it was signed with rather than being open-ended.
	//
	// Signed by the ACCOUNT key, delegating to the origin signer: exactly the claim the contract
	// verifies, which is "account A allows signer S to act for it, here".
	const savedDelegations: SavedDelegation[] = [];
	for (const delegation of granted?.delegations || []) {
		const signature = await accountGenerator.signTextMessage(
			delegationMessage({
				delegate: originAccount.address,
				contract: delegation.contract,
				chainId: delegation.chainId,
				deadline: delegation.deadline,
			}),
			accountObject.privateKey,
		);
		savedDelegations.push({
			chainId: delegation.chainId,
			contract: delegation.contract,
			delegate: originAccount.address,
			deadline: delegation.deadline,
			signature,
		});
	}

	return {
		address: account.localAccount.address,
		signer: {
			origin,
			publicKey: originAccount.publicKey,
			address: originAccount.address,
			privateKey: originAccount.privateKey,
		},
		keySet,
		dataSecret,
		metadata: {},
		mechanismUsed: account.signer.mechanismUsed,
		savedPublicKeyPublicationSignature,
		savedDelegations,
		permissions: granted?.permissions,
		accountType: accountGenerator.type,
	};
}

///////////////////////////////////////////////////////////////////////////////////////////////////
// TAKEN FROM https://github.com/paulmillr/micro-eth-signer/
///////////////////////////////////////////////////////////////////////////////////////////////////
const ethHexStartRe = /^0[xX]/;
export function strip0x(hex: string): string {
	return hex.replace(ethHexStartRe, '');
}
export function add0x(hex: string): string {
	return ethHexStartRe.test(hex) ? hex : `0x${hex}`;
}

export function astr(str: unknown) {
	if (typeof str !== 'string') throw new Error('string expected');
}

const RE = /^(0[xX])?([0-9a-fA-F]{40})?$/;
export function parse(address: string) {
	astr(address);
	const res = address.match(RE) || [];
	const hasPrefix = res[1] != null;
	const data = res[2];
	if (!data) {
		const len = hasPrefix ? 42 : 40;
		throw new Error(`address must be ${len}-char hex, got ${address.length}-char ${address}`);
	}
	return {hasPrefix, data};
}

export function addChecksum(nonChecksummedAddress: string): string {
	const low = parse(nonChecksummedAddress).data.toLowerCase();
	const hash = bytesToHex(keccak_256(low));
	let checksummed = '';
	for (let i = 0; i < low.length; i++) {
		const hi = Number.parseInt(hash[i], 16);
		const li = low[i];
		checksummed += hi <= 7 ? li : li.toUpperCase(); // if char is 9-f, upcase it
	}
	return add0x(checksummed);
}

export function fromPublicKey(key: string | Uint8Array): string {
	if (!key) throw new Error('invalid public key: ' + key);
	const pub65b = secp256k1.ProjectivePoint.fromHex(key).toRawBytes(false);
	const hashed = keccak_256(pub65b.subarray(1, 65));
	return addChecksum(bytesToHex(hashed).slice(24)); // slice 24..64
}

export function fromPrivateKey(key: string | Uint8Array): string {
	if (typeof key === 'string') key = strip0x(key);
	return fromPublicKey(secp256k1.getPublicKey(key, false));
}
///////////////////////////////////////////////////////////////////////////////////////////////////

export type * from './types.js';
export * from './crypto.js';
export * from './permissions.js';
export * from './access.js';
export * from './oauth-callback.js';
export * from './oauth-state.js';
export * from './local-provider.js';
