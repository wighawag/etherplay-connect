import type {OauthMechanism} from '@etherplay/connect-core';

/** What the user knows the identity provider as. */
export function nameOfProvider(provider: OauthMechanism['provider']): string {
	if (provider.id === 'google') {
		return 'Google';
	}
	if (provider.id === 'facebook') {
		return 'Facebook';
	}
	if ('connection' in provider) {
		return provider.connection === 'twitter' ? 'X' : provider.connection;
	}
	return provider.id;
}
