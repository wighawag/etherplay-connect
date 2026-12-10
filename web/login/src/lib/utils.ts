export function debounce<T extends (...args: any[]) => any>(func: T, delay: number): T {
	let timeoutId: number | undefined;
	return ((...args: Parameters<T>) => {
		if (timeoutId) {
			clearTimeout(timeoutId);
		}
		timeoutId = setTimeout(() => {
			func(...args);
		}, delay);
	}) as T;
}
