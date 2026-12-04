import {spawn, type ChildProcess} from 'node:child_process';
import net from 'node:net';

/**
 * A local anvil node with a chain id of its own, one per test.
 *
 * A FRESH chain id per test is the point, not a convenience: MetaMask keeps state per chain id
 * (the networks it knows, the nonces it caches, the scopes a site is permitted on), so a test that
 * reused a chain id would inherit another test's wallet state. A dev chain with a brand new id is
 * also exactly what an app in development hands its users on every fresh start.
 *
 * Ports come from 86xx: 8545/8546 are the usual dev-node ports and are often held by another
 * project on the same machine.
 */
export type Anvil = {
	chainId: number;
	url: string;
	close: () => Promise<void>;
};

const FIRST_PORT = 8600;
const LAST_PORT = 8699;

function portIsFree(port: number): Promise<boolean> {
	return new Promise((resolve) => {
		const server = net.createServer();
		server.once('error', () => resolve(false));
		server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
	});
}

async function freePort(): Promise<number> {
	for (let port = FIRST_PORT; port <= LAST_PORT; port++) {
		if (await portIsFree(port)) return port;
	}
	throw new Error(`no free port in ${FIRST_PORT}-${LAST_PORT}`);
}

/** A chain id no earlier run used and no network MetaMask ships with is likely to have. */
export function freshChainId(): number {
	return 1_000_000 + Math.floor(Math.random() * 900_000_000);
}

export async function rpc<T = unknown>(url: string, method: string, params: unknown[] = []): Promise<T> {
	const response = await fetch(url, {
		method: 'POST',
		headers: {'content-type': 'application/json'},
		body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}),
	});
	const body = await response.json();
	if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
	return body.result as T;
}

export async function startAnvil(chainId = freshChainId()): Promise<Anvil> {
	const port = await freePort();
	const child: ChildProcess = spawn('anvil', ['--port', String(port), '--chain-id', String(chainId), '--silent'], {
		stdio: 'ignore',
	});
	// Without a listener, a missing `anvil` (ENOENT) is an unhandled 'error' that kills the worker.
	let spawnError: Error | undefined;
	child.once('error', (e) => (spawnError = e));
	const url = `http://127.0.0.1:${port}`;
	const exited = () => child.exitCode !== null || child.signalCode !== null;
	const close = async () => {
		if (exited() || spawnError) return;
		const gone = new Promise<void>((resolve) => child.once('exit', () => resolve()));
		child.kill('SIGTERM');
		const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);
		await gone;
		clearTimeout(timer);
	};
	const deadline = Date.now() + 15_000;
	for (;;) {
		if (spawnError) throw new Error(`could not start anvil (is Foundry installed?): ${spawnError.message}`);
		if (exited()) throw new Error(`anvil exited with ${child.exitCode ?? child.signalCode}`);
		try {
			const id = Number(await rpc<string>(url, 'eth_chainId'));
			if (id !== chainId) throw new Error(`anvil on ${url} reports chain ${id}, expected ${chainId}`);
			return {chainId, url, close};
		} catch (e) {
			if (Date.now() > deadline) {
				await close();
				throw e;
			}
			await new Promise((r) => setTimeout(r, 100));
		}
	}
}

/** The receipt of `hash`, or null if it is not mined within `ms`. */
export async function receiptOf(
	url: string,
	hash: string,
	ms = 30_000,
): Promise<{status: string; from: string; blockNumber: string} | null> {
	const deadline = Date.now() + ms;
	while (Date.now() < deadline) {
		const receipt = await rpc<{status: string; from: string; blockNumber: string} | null>(
			url,
			'eth_getTransactionReceipt',
			[hash],
		).catch(() => null);
		if (receipt) return receipt;
		await new Promise((r) => setTimeout(r, 250));
	}
	return null;
}
