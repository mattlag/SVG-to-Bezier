import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const output = join('dist', 'svg-to-bezier');
const entry = readFileSync(join('src', 'svg-to-bezier.js'), 'utf8');
const versionLine = /Version: [^\r\n]+/;

if (!version || !versionLine.test(entry)) {
	throw new Error('Missing package version or Version: header in svg-to-bezier.js');
}

mkdirSync(output, { recursive: true });
for (const file of readdirSync('src')) {
	const destination = join(output, file);
	if (file === 'svg-to-bezier.js') {
		writeFileSync(destination, entry.replace(versionLine, `Version: ${version}`));
	} else {
		copyFileSync(join('src', file), destination);
	}
}

console.log(`Built SVG to Bezier ${version} in ${output}`);
