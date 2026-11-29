import { readdir, readFile, writeFile } from 'node:fs/promises';

const iconsDirectory = new URL('../node_modules/@taiga-ui/icons/src/', import.meta.url);
const strokeWidthPattern = /stroke-width="calc\(\(100vw\s*-\s*100vh\)\s*\/\s*10\)"/g;
const files = await readdir(iconsDirectory);
let patched = 0;

for (const file of files) {
	if (!file.endsWith('.svg')) {
		continue;
	}

	const path = new URL(file, iconsDirectory);
	const source = await readFile(path, 'utf8');
	const normalized = source.replace(strokeWidthPattern, 'stroke-width="2"');

	if (normalized !== source) {
		await writeFile(path, normalized);
		patched++;
	}
}

console.info(`[icons] normalized stroke width in ${patched} Taiga SVGs`);
