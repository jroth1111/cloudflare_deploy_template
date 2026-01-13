export function getArgValue(flag: string): string | null {
	const index = process.argv.indexOf(flag);
	if (index === -1) {
		return null;
	}
	return process.argv[index + 1] ?? null;
}

export function hasFlag(flag: string): boolean {
	return process.argv.includes(flag);
}
