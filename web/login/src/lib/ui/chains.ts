// Named where it is known, and shown as a raw id where it is not. Inventing a friendly name for an
// unknown chain would be worse than the number: it would be a claim nobody checked.
const CHAIN_NAMES: Record<number, string> = {
	1: 'Ethereum',
	10: 'Optimism',
	100: 'Gnosis',
	137: 'Polygon',
	8453: 'Base',
	42161: 'Arbitrum One',
	11155111: 'Sepolia',
	31337: 'a local development chain',
};

export function chainName(chainId: number): string {
	return CHAIN_NAMES[chainId] || `chain ${chainId}`;
}

export function shortAddress(address: string): string {
	return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
