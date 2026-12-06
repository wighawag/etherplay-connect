import {describe, expect, it} from 'vitest';
import {hkdfSync} from 'node:crypto';
import {keccak_256} from '@noble/hashes/sha3';
import {bytesToHex} from '@noble/hashes/utils';
import {secp256k1} from '@noble/curves/secp256k1';
import type {AccountGenerator, PrivateKeyAccount} from '@etherplay/wallet-connector';
import {recoverAccount} from 'delegated-identity';
import {
	delegationMessage,
	deriveDataSecret,
	deriveKeySet,
	deriveOriginAccount,
	deriveOriginKeys,
	ORIGIN_DATA_SECRET_LABEL,
	fromMnemonicToHDKey,
	fromPublicKey,
	fromSignatureToKey,
	originKeyMessage,
	originPublicKeyPublicationMessage,
	fromEntropyKeyToMnemonic,
} from '../src/index.js';
import type {EtherplayAccount} from '../src/types.js';

// A real signer, not a stub: a delegation credential is only worth testing if it is a signature
// somebody can actually recover an address from, the way the verifying contract will.
//
// The message bytes themselves are NOT pinned here. They are consensus between this and the
// Solidity that verifies them, so they are pinned in @etherplay/delegation against `vectors.json`,
// from both languages at once. What is pinned here is what this package is responsible for: which
// credentials get minted, for whom, and over which terms.
const EIP191MessagePrefix = '\x19Ethereum Signed Message:\n';
const encoder = new TextEncoder();

function hashTextMessage(message: string): Uint8Array {
	const bytes = encoder.encode(message);
	const prefixBytes = encoder.encode(`${EIP191MessagePrefix}${bytes.length}`);
	const full = new Uint8Array(prefixBytes.length + bytes.length);
	full.set(prefixBytes, 0);
	full.set(bytes, prefixBytes.length);
	return keccak_256(full);
}

const signedMessages: {message: string; privateKey: `0x${string}`}[] = [];

const accountGenerator: AccountGenerator = {
	type: 'ethereum',
	fromMnemonicToAccount(mnemonic: string, index: number): PrivateKeyAccount {
		const hdkey = fromMnemonicToHDKey(mnemonic, index);
		if (!hdkey.privateKey) {
			throw new Error('invalid key');
		}
		return {
			// deliberately EIP-55 checksummed, like viem returns it, so the lowercasing the contract
			// depends on cannot silently come from the generator instead of from us.
			address: fromPublicKey(secp256k1.getPublicKey(hdkey.privateKey, false)) as `0x${string}`,
			privateKey: `0x${bytesToHex(hdkey.privateKey)}`,
			publicKey: `0x${bytesToHex(secp256k1.getPublicKey(hdkey.privateKey, false))}`,
		};
	},
	async signTextMessage(message: string, privateKey: `0x${string}`): Promise<`0x${string}`> {
		signedMessages.push({message, privateKey});
		const signature = secp256k1.sign(hashTextMessage(message), privateKey.slice(2));
		const postfix = signature.recovery === 1 ? '1c' : '1b';
		return `0x${signature.toCompactHex()}${postfix}`;
	},
};

function recoverAddress(message: string, signature: `0x${string}`): `0x${string}` {
	const hex = signature.slice(2);
	const recovery = Number.parseInt(hex.slice(128, 130), 16) - 27;
	const publicKey = secp256k1.Signature.fromCompact(hex.slice(0, 128))
		.addRecoveryBit(recovery)
		.recoverPublicKey(bytesToHex(hashTextMessage(message)))
		.toRawBytes(false);
	return fromPublicKey(publicKey).toLowerCase() as `0x${string}`;
}

const ORIGIN = 'https://app.example.com';
const ACCOUNT_KEY = `0x${'11'.repeat(32)}` as const;
const CONTRACT = '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512' as const;
const OTHER_CONTRACT = '0x5fbdb2315678afecb367f032d93f642f64180aa3' as const;

function anAccount(): EtherplayAccount {
	const mnemonic = fromEntropyKeyToMnemonic(ACCOUNT_KEY);
	return {
		localAccount: {
			address: accountGenerator.fromMnemonicToAccount(mnemonic, 0).address,
			index: 0,
			key: ACCOUNT_KEY,
		},
		signer: {mechanismUsed: {type: 'email', email: 'test@example.com', mode: 'otp'}},
		accountType: accountGenerator.type,
	};
}

// Hard constraint: the derived signer address is a pure function of the account key and this
// message. Changing it re-derives every existing user onto a different signer, orphaning funds and
// onchain state attached to the old one, with no migration path.
describe('originKeyMessage', () => {
	it('is exactly these bytes', () => {
		expect(originKeyMessage(ORIGIN)).toBe(
			'Origin: https://app.example.com\n' +
				'\n' +
				'IMPORTANT: Only sign on trusted websites.\n' +
				'\n' +
				'This grants access to your private session account.\n' +
				'\n' +
				'Verify before proceeding.',
		);
	});
});

// Frozen: hosted accounts save signatures over these bytes, and missiv, the push notification
// server and the trigger service verify them. A change to the text in this package OR in whichever
// package defines it fails here, before it reaches a signature nobody can verify any more.
describe('originPublicKeyPublicationMessage', () => {
	it('is exactly these bytes', () => {
		const keySet = {
			signing: {publicKey: `0x${'a1'.repeat(32)}` as const},
			encryption: {publicKey: `0x${'b2'.repeat(32)}` as const},
		};
		expect(originPublicKeyPublicationMessage(ORIGIN, keySet)).toBe(
			'Origin: https://app.example.com\n' +
				'\n' +
				'IMPORTANT: Only sign on trusted websites.\n' +
				'\n' +
				'This authorizes the following keys for your account:\n' +
				'\n' +
				'Signing key, to act for your account in this app:\n' +
				`ed25519:0x${'a1'.repeat(32)}\n` +
				'\n' +
				'Encryption key, for others to send you encrypted messages:\n' +
				`x25519:0x${'b2'.repeat(32)}`,
		);
	});
});

// Frozen: the data secret is the root of every key an app derives for an account's data, so another
// label, salt, hash or length is another secret, and whatever those keys owned or encrypted (a waxdb
// record's owner, its payload) is lost to every user at once.
describe('deriveDataSecret', () => {
	const ENTROPY = `0x${'42'.repeat(32)}` as const;

	it('is HKDF-SHA256 of the origin entropy, empty salt, under exactly this label', () => {
		expect(ORIGIN_DATA_SECRET_LABEL).toBe('etherplay-connect origin data secret');
		// Computed with `node:crypto`, not with the library the implementation uses...
		const expected = Buffer.from(
			hkdfSync('sha256', Buffer.from(ENTROPY.slice(2), 'hex'), Buffer.alloc(0), ORIGIN_DATA_SECRET_LABEL, 32),
		).toString('hex');
		expect(deriveDataSecret(ENTROPY)).toBe(`0x${expected}`);
		// ...and pinned as bytes, so a change to the label constant itself fails too.
		expect(deriveDataSecret(ENTROPY)).toBe('0x7eef1e19a7c920d42fe1a64a47395ce8abe1b48fc279dbf8492c244a5e9878c0');
	});

	it('is not the entropy, nor a key of the key set derived from it', () => {
		const dataSecret = deriveDataSecret(ENTROPY);
		const keySet = deriveKeySet(ENTROPY);
		expect(dataSecret).not.toBe(ENTROPY);
		expect(dataSecret).not.toBe(keySet.signing.privateKey);
		expect(dataSecret).not.toBe(keySet.encryption.privateKey);
	});

	it('refuses an input that is not 32 bytes', () => {
		expect(() => deriveDataSecret(`0x${'42'.repeat(31)}`)).toThrow(/32 bytes/);
	});
});

describe('deriveOriginAccount', () => {
	it('derives the data secret from the origin entropy, beside the signer and the key set', async () => {
		const account = anAccount();
		const originAccount = await deriveOriginAccount(ORIGIN, account, accountGenerator);

		const accountObject = accountGenerator.fromMnemonicToAccount(
			fromEntropyKeyToMnemonic(account.localAccount.key),
			account.localAccount.index,
		);
		const originKeySignature = await accountGenerator.signTextMessage(
			originKeyMessage(ORIGIN),
			accountObject.privateKey,
		);
		const originKey = fromSignatureToKey(originKeySignature);
		expect(originAccount.dataSecret).toBe(deriveDataSecret(originKey));
		expect(originAccount.dataSecret).toMatch(/^0x[0-9a-f]{64}$/);
		// The one derivation both sign-in paths call returns the same value: the wallet path gets its
		// data secret from here, with the signature the wallet gave it.
		expect(deriveOriginKeys(originKeySignature, accountGenerator).dataSecret).toBe(originAccount.dataSecret);

		// NOT from the signer's private key (its public key is public, so what is derived from it falls
		// with it), and not one of the keys that do something else.
		expect(originAccount.dataSecret).not.toBe(deriveDataSecret(originAccount.signer.privateKey));
		expect(originAccount.dataSecret).not.toBe(originAccount.signer.privateKey);
		expect(originAccount.dataSecret).not.toBe(originAccount.keySet.signing.privateKey);
		expect(originAccount.dataSecret).not.toBe(originAccount.keySet.encryption.privateKey);
		// ...and it is not the entropy itself, which must not be at rest in an app's storage.
		expect(originAccount.dataSecret).not.toBe(originKey);
	});

	it('derives another data secret for another origin and for another account', async () => {
		const here = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator);
		const elsewhere = await deriveOriginAccount('https://other.example.com', anAccount(), accountGenerator);
		const otherKey = `0x${'22'.repeat(32)}` as const;
		const someoneElse = await deriveOriginAccount(
			ORIGIN,
			{
				...anAccount(),
				localAccount: {
					address: accountGenerator.fromMnemonicToAccount(fromEntropyKeyToMnemonic(otherKey), 0).address,
					index: 0,
					key: otherKey,
				},
			},
			accountGenerator,
		);

		// Per (account, origin), like the signer: two apps cannot link a user through it, nor read each
		// other's data, and two users of one app share nothing.
		expect(elsewhere.dataSecret).not.toBe(here.dataSecret);
		expect(someoneElse.dataSecret).not.toBe(here.dataSecret);
	});

	it('mints nothing when nothing was granted', async () => {
		signedMessages.length = 0;
		const originAccount = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator);

		// A credential nobody approved must not exist. This is the whole enforcement: not a flag on
		// something handed over anyway, but the thing never being produced.
		expect(originAccount.savedDelegations).toEqual([]);
		expect(signedMessages.map((m) => m.message)).toEqual([
			originKeyMessage(ORIGIN),
			originPublicKeyPublicationMessage(ORIGIN, originAccount.keySet),
		]);
	});

	it('derives the key set from the origin entropy and signs a publication of it that verifies', async () => {
		const account = anAccount();
		const originAccount = await deriveOriginAccount(ORIGIN, account, accountGenerator);

		// Beside the signer, from the same origin entropy (the hash of the account's signature over
		// `originKeyMessage`), the same derivation any device or wallet holding the account runs.
		const accountObject = accountGenerator.fromMnemonicToAccount(
			fromEntropyKeyToMnemonic(account.localAccount.key),
			account.localAccount.index,
		);
		const originKey = fromSignatureToKey(
			await accountGenerator.signTextMessage(originKeyMessage(ORIGIN), accountObject.privateKey),
		);
		expect(originAccount.keySet).toEqual(deriveKeySet(originKey));
		// ...and NOT from the signer's private key, whose public key is public (it sends transactions
		// and signs delegations): a key set derived from it would fall with it.
		expect(originAccount.keySet).not.toEqual(deriveKeySet(originAccount.signer.privateKey));
		expect(originAccount.keySet.signing.publicKey).toMatch(/^0x[0-9a-f]{64}$/);
		expect(originAccount.keySet.encryption.publicKey).toMatch(/^0x[0-9a-f]{64}$/);

		// Checked with the verifier the services run, not with a helper of this test.
		const recovered = await recoverAccount({
			appOrigin: ORIGIN,
			keySet: originAccount.keySet,
			ownershipSignature: originAccount.savedPublicKeyPublicationSignature!,
		});
		expect(recovered).toBe(account.localAccount.address.toLowerCase());
	});

	it('mints one credential per granted pair, signed by the account, delegating to the signer', async () => {
		const account = anAccount();
		const deadline = 1767225600;
		const originAccount = await deriveOriginAccount(ORIGIN, account, accountGenerator, {
			delegations: [{chainId: 31337, contract: CONTRACT, deadline}],
		});

		expect(originAccount.savedDelegations).toHaveLength(1);
		const saved = originAccount.savedDelegations[0];
		expect(saved).toMatchObject({
			chainId: 31337,
			contract: CONTRACT,
			delegate: originAccount.signer.address,
			deadline,
		});

		// Exactly the claim the contract verifies: recovered from the bytes the contract rebuilds.
		const message = delegationMessage({
			delegate: originAccount.signer.address,
			contract: CONTRACT,
			chainId: 31337,
			deadline,
		});
		expect(recoverAddress(message, saved.signature)).toBe(account.localAccount.address.toLowerCase());
	});

	it('binds each credential to its own contract, chain and deadline', async () => {
		// The bound the whole design rests on, seen from this side: four grants that differ in one
		// field each must produce four different signatures. If any two collide, one of those fields
		// is not reaching the signed bytes, and a credential for one contract would be redeemable at
		// another.
		const originAccount = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator, {
			delegations: [
				{chainId: 31337, contract: CONTRACT, deadline: 0},
				{chainId: 31337, contract: OTHER_CONTRACT, deadline: 0},
				{chainId: 1, contract: CONTRACT, deadline: 0},
				{chainId: 31337, contract: CONTRACT, deadline: 1767225600},
			],
		});

		const signatures = originAccount.savedDelegations.map((d) => d.signature);
		expect(new Set(signatures).size).toBe(4);
	});

	it('carries the outcomes through, including the refusals', async () => {
		// A denial has to REACH the app. An absent credential says "you have nothing"; it does not
		// say whether the user declined, whether the wallet could not understand the request, or
		// whether the app forgot to ask, and those three call for different remedies.
		const outcomes = [
			{
				request: {type: 'delegation' as const, required: false, chainId: 1, contract: CONTRACT},
				granted: false as const,
				reason: 'denied' as const,
			},
			{
				request: {type: 'unrecognized' as const, required: false, requestedType: 'teleport'},
				granted: false as const,
				reason: 'unsupported' as const,
			},
		];
		const originAccount = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator, {permissions: outcomes});

		expect(originAccount.permissions).toEqual(outcomes);
		expect(originAccount.savedDelegations).toEqual([]);
	});

	it('returns no entropy key on the signer, only the derived key', async () => {
		// The signer used to carry `mnemonicKey`, which was `originKey`: the ENTROPY this whole origin
		// account derives from, not one derived key. `@etherplay/connect` persists what this function
		// returns to both `localStorage` and `sessionStorage`, so anything on it is at rest in the
		// app's storage, and the entropy reconstructs every key this origin could ever derive rather
		// than the single key the session signs with.
		//
		// Asserted here, at the derivation, because this is where it would be reintroduced: it is one
		// line next to fields that DO belong, and it is the hosted path, so it reaches every app
		// signing in through the wallet host. The type alone does not stop an excess property arriving
		// at runtime through a build that skips type-checking.
		const originAccount = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator);

		expect(originAccount.signer).not.toHaveProperty('mnemonicKey');
		expect(originAccount.signer.privateKey).toMatch(/^0x[0-9a-f]{64}$/);
		// ...and the derived key is genuinely not the entropy it came from.
		const accountObject = accountGenerator.fromMnemonicToAccount(
			fromEntropyKeyToMnemonic(anAccount().localAccount.key),
			anAccount().localAccount.index,
		);
		const originKey = fromSignatureToKey(
			await accountGenerator.signTextMessage(originKeyMessage(ORIGIN), accountObject.privateKey),
		);
		expect(originAccount.signer.privateKey).not.toBe(originKey);
	});

	it('does not feed the credentials back into the signer derivation', async () => {
		const account = anAccount();
		const originAccount = await deriveOriginAccount(ORIGIN, account, accountGenerator, {
			delegations: [{chainId: 1, contract: CONTRACT, deadline: 0}],
		});

		// re-derive by hand from originKeyMessage alone, as before any of this existed
		const accountObject = accountGenerator.fromMnemonicToAccount(
			fromEntropyKeyToMnemonic(account.localAccount.key),
			account.localAccount.index,
		);
		const originKeySignature = await accountGenerator.signTextMessage(
			originKeyMessage(ORIGIN),
			accountObject.privateKey,
		);
		const expected = accountGenerator.fromMnemonicToAccount(
			fromEntropyKeyToMnemonic(fromSignatureToKey(originKeySignature)),
			0,
		);

		expect(originAccount.signer.address).toBe(expected.address);
	});

	it('derives the same signer and the same credentials every time', async () => {
		const grant = {delegations: [{chainId: 31337, contract: CONTRACT, deadline: 1767225600}]};
		const first = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator, grant);
		const second = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator, grant);

		// deterministic ECDSA: one delegate per account per origin, forever, on every device. This
		// is why the signer needs no nonce or index, and why a lost credential can always be
		// reminted by signing in again rather than migrated.
		expect(second.signer.address).toBe(first.signer.address);
		expect(second.savedDelegations).toEqual(first.savedDelegations);
		// ...and one key set and one publication of it, so every device publishes the same keys.
		expect(second.keySet).toEqual(first.keySet);
		// ...and one data secret, so every device derives the same keys for the account's data.
		expect(second.dataSecret).toBe(first.dataSecret);
		expect(second.savedPublicKeyPublicationSignature).toBe(first.savedPublicKeyPublicationSignature);
	});

	it('keeps the credentials distinct from the public key publication signature', async () => {
		const originAccount = await deriveOriginAccount(ORIGIN, anAccount(), accountGenerator, {
			delegations: [{chainId: 1, contract: CONTRACT, deadline: 0}],
		});

		// a user who consented to an encryption key has not consented to a key that spends gas.
		expect(originAccount.savedDelegations[0].signature).not.toBe(originAccount.savedPublicKeyPublicationSignature);
	});
});
