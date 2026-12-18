import { tagConvertPath } from '../src/tag-convert-path.js';

const tolerance = 0.1; // SVG units, before transforms
const intervals = 20;

function point({ x, y }) {
	if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Non-finite Bezier point');
	return `${x} ${y}`;
}

function toPathData(paths) {
	let d = '';
	for (const path of paths) {
		if (!path.length) continue;
		d += `M${point(path[0][0])}`;
		for (const [, a, b, end] of path) {
			d += a ? `C${point(a)} ${point(b)} ${point(end)}` : `L${point(end)}`;
		}
	}
	return d;
}

export async function comparePathData(svg) {
	let count = 0;
	let maxLengthDifference = 0;
	let maxOffset = 0;
	let start = performance.now();

	for (const original of svg.querySelectorAll('path[d]')) {
		const d = original.getAttribute('d').trim();
		if (!d) continue;

		const data = toPathData(tagConvertPath({ attributes: { d } }));
		const length = original.getTotalLength();
		if (!data && !length) continue;
		if (!data) throw new Error('No Bezier segments for a nonempty path');
		count++;

		const converted = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		converted.setAttribute('d', data);
		const convertedLength = converted.getTotalLength();
		maxLengthDifference = Math.max(maxLengthDifference, Math.abs(length - convertedLength));

		// Sample the same fraction of each path, including both ends.
		for (let i = 0; i <= intervals; i++) {
			const a = original.getPointAtLength((length * i) / intervals);
			const b = converted.getPointAtLength((convertedLength * i) / intervals);
			maxOffset = Math.max(maxOffset, Math.hypot(a.x - b.x, a.y - b.y));

			// Long Inkscape paths can take several frames to measure.
			if (performance.now() - start > 16) {
				await new Promise((resolve) => setTimeout(resolve, 0));
				start = performance.now();
			}
		}
	}

	const passed = maxLengthDifference <= tolerance && maxOffset <= tolerance;
	return { count, passed, maxLengthDifference, maxOffset };
}
