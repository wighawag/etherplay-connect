// `pnpm manual`: the fixture app and a fresh anvil chain, for a HUMAN with their own MetaMask.
// Prints the URL to open, keeps running until Ctrl-C, and stops anvil and the server on the way out.
import {serveApp} from './harness.js';
import {startAnvil} from './anvil.js';

const target = process.argv.includes('--signed-in') ? 'SignedIn' : 'WalletConnected';
// The app first: a failed build then leaves nothing running.
const server = await serveApp();
const anvil = await startAnvil().catch(async (e) => {
	await server.close();
	throw e;
});
const query = new URLSearchParams({
	chainId: String(anvil.chainId),
	rpc: anvil.url,
	chainName: `Dev ${anvil.chainId}`,
	target,
});
console.log(`
anvil: chain id ${anvil.chainId} at ${anvil.url} (a chain id MetaMask has never seen)
open:  ${server.url}/?${query}

Import an account of anvil's mnemonic into MetaMask to have funds, e.g. its first one:
  0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
Ctrl-C stops anvil and the server.
`);

let stopping = false;
const stop = async () => {
	if (stopping) return;
	stopping = true;
	await server.close().catch(() => {});
	await anvil.close().catch(() => {});
	process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
