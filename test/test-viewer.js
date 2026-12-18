import { SVGtoBezier } from '../src/svg-to-bezier.js';
import { buildCanvasGeometry, drawCanvasGeometry } from './canvas-drawing.js?v=6';

const toolbar = document.querySelector('fieldset');
toolbar.querySelector('legend').insertAdjacentHTML(
	'afterend',
	`<label>
		Fill
		<select id="fill">
			<option value="nonzero">Nonzero (SVG default)</option>
			<option value="evenodd">Even-odd</option>
			<option value="paths">Color by path</option>
		</select>
	</label>
	<label><input type="checkbox" id="outline" /> Outline</label>
	<label><input type="checkbox" id="endpoints" /> Endpoints</label>
	<label><input type="checkbox" id="controls" /> Off-curve points</label>
	<button id="reset-rendering">Reset rendering</button>`,
);

const fill = document.getElementById('fill');
const outline = document.getElementById('outline');
const endpoints = document.getElementById('endpoints');
const controls = document.getElementById('controls');
const previewZoom = document.getElementById('preview-zoom');
const views = [];
let blackOutline = false;

if (previewZoom) document.body.style.setProperty('--preview-zoom', previewZoom.value);
resetRendering();

fill.onchange = () => {
	outline.checked = fill.value === 'paths' || blackOutline;
};
outline.onchange = () => {
	if (fill.value !== 'paths') blackOutline = outline.checked;
};
toolbar.onchange = (event) => {
	if (event.target === previewZoom) {
		document.body.style.setProperty('--preview-zoom', previewZoom.value);
		for (const view of views) view.resetView(true);
	} else {
		redrawAll();
	}
};
document.getElementById('reset-rendering').onclick = resetRendering;

function resetRendering() {
	const suite = document.body.classList.contains('suite');
	fill.value = suite ? 'paths' : 'nonzero';
	blackOutline = false;
	outline.checked = endpoints.checked = controls.checked = suite;
	redrawAll();
}

function redrawAll() {
	for (const view of views) view.redrawCanvas();
}

export function createViewer(root, name = '') {
	const suffix = name ? `-${name}` : '';
	const heading = name ? 'h4' : 'h2';
	const sourceId = name ? `pre-src-${name}` : 'input-code';
	const dataId = name ? `post-src-${name}` : 'output-code';
	root.innerHTML = `
		${name ? '<header><h3></h3><span class="zoom"></span></header>' : ''}
		<p role="alert" id="error${suffix}"></p>
		<div class="comparison">
			<section>
				<header>
					<${heading}>Source SVG</${heading}>
					<button aria-controls="${sourceId}" aria-expanded="false">Show SVG code</button>
				</header>
				<div class="preview">
					<img id="${name ? `pre-img-${name}` : 'input-svg'}" alt="Original SVG" hidden />
				</div>
			</section>
			<section>
				<header>
					<${heading}>Bezier output</${heading}>
					<button aria-controls="${dataId}" aria-expanded="false">Show Bezier data</button>
					<span id="summary${suffix}" role="status"></span>
				</header>
				<div class="preview">
					<canvas id="${name ? `post-img-${name}` : 'output-canvas'}"
						aria-label="Parsed Bezier paths"></canvas>
				</div>
			</section>
		</div>
		<div class="code">
			<textarea id="${sourceId}" aria-label="SVG code" spellcheck="false" wrap="off"
				${name ? 'readonly' : 'placeholder="Paste SVG code here"'} hidden></textarea>
			<textarea id="${dataId}" aria-label="Bezier data" readonly wrap="off" hidden></textarea>
		</div>`;
	if (name) root.querySelector('h3').textContent = name;
	const source = document.getElementById(sourceId);
	const data = document.getElementById(dataId);
	const image = root.querySelector('img');
	const error = root.querySelector('[role="alert"]');
	const summary = root.querySelector('[role="status"]');
	const zoomPanel = (name ? root : toolbar).querySelector('.zoom');
	if (name) zoomPanel.before(summary);
	const padding = parseFloat(getComputedStyle(image).paddingLeft);
	const setScene = setupCanvas(root.querySelector('canvas'), zoomPanel, suffix, padding);
	let paths = null;

	for (const button of root.querySelectorAll('button[aria-controls]')) {
		const panel = document.getElementById(button.getAttribute('aria-controls'));
		button.onclick = () => {
			panel.hidden = !panel.hidden;
			button.setAttribute('aria-expanded', String(!panel.hidden));
			button.textContent = `${panel.hidden ? 'Show' : 'Hide'} ${panel.getAttribute('aria-label')}`;
			if (!panel.hidden) {
				if (panel === data) showData();
				panel.focus();
			}
		};
	}

	function showData() {
		if (!data.hidden && paths && !data.value) {
			data.value = JSON.stringify(paths).replaceAll('],', '],\n');
		}
	}

	function convert() {
		error.textContent = '';
		summary.textContent = '';
		data.value = '';
		paths = null;
		image.hidden = true;
		if (image.src) URL.revokeObjectURL(image.src);
		image.removeAttribute('src');

		const text = source.value.trim();
		if (!text) {
			if (name) error.textContent = `${name}.svg is empty.`;
			return setScene(null, null);
		}

		const parser = new DOMParser();
		const doc = parser.parseFromString(text, 'image/svg+xml');
		let svg = doc.documentElement;
		if (svg.localName !== 'svg' || doc.querySelector('parsererror')) {
			error.textContent = 'Expected a valid SVG document.';
			return setScene(null, null);
		}
		// Pasted fragments without xmlns have no SVG sizing APIs. Normalize only the preview.
		if (!svg.namespaceURI) {
			svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
			svg = parser.parseFromString(svg.outerHTML, 'image/svg+xml').documentElement;
		}

		let geometry;
		try {
			paths = SVGtoBezier(text);
			geometry = buildCanvasGeometry(paths);
			const count = paths.reduce((sum, path) => sum + path.length, 0);
			summary.textContent = `Paths: ${paths.length} · Segments: ${count}`;
			showData();
		} catch (err) {
			error.textContent = `Could not convert SVG: ${err.message}`;
			console.error(err);
		}

		const viewport = getViewport(svg, paths || []);
		if (name) {
			// Size suite previews from the source, not the bounds of the parsed geometry.
			const width = svg.width?.baseVal.value || svg.viewBox?.baseVal.width || 300;
			const height = svg.height?.baseVal.value || svg.viewBox?.baseVal.height || 300;
			root.style.setProperty('--preview-width', `${width}px`);
			root.style.setProperty('--preview-ratio', `${width} / ${height}`);
		}
		if (!svg.hasAttribute('viewBox')) {
			const { x, y, width, height } = viewport;
			svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
		}
		const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml' });
		image.src = URL.createObjectURL(blob);
		image.hidden = false;
		setScene(geometry, viewport);
		return geometry ? svg : null;
	}

	image.onerror = () => {
		error.textContent = 'Could not display the source SVG.';
	};
	return { source, convert, error };
}

function getViewport(svg, paths) {
	const box = svg.viewBox?.baseVal;
	if (box?.width > 0 && box.height > 0) return box;

	// Many test files have no viewBox or dimensions. Fit both previews to the same bounds.
	let left = Infinity;
	let top = Infinity;
	let right = -Infinity;
	let bottom = -Infinity;
	for (const path of paths) {
		for (const curve of path) {
			for (const point of curve) {
				if (!point) continue;
				left = Math.min(left, point.x);
				top = Math.min(top, point.y);
				right = Math.max(right, point.x);
				bottom = Math.max(bottom, point.y);
			}
		}
	}
	const width = svg.width?.baseVal.value;
	const height = svg.height?.baseVal.value;
	if (!Number.isFinite(left)) return { x: 0, y: 0, width: width || 300, height: height || 150 };
	return {
		x: width ? 0 : left,
		y: height ? 0 : top,
		width: width || Math.max(1, right - left),
		height: height || Math.max(1, bottom - top),
	};
}

function setupCanvas(canvas, panel, suffix, padding) {
	panel.innerHTML = `
		<button id="zoom-out${suffix}" aria-label="Zoom out">−</button>
		<output id="zoom${suffix}" aria-label="Zoom level">100%</output>
		<button id="zoom-in${suffix}" aria-label="Zoom in">+</button>
		<button id="reset${suffix}" title="Center at one CSS pixel per SVG unit">1:1</button>
		<button id="fit${suffix}">Fit</button>`;
	const level = panel.querySelector('output');
	const ctx = canvas.getContext('2d');
	let geometry;
	let viewport;
	let scale = 1;
	let fitting = true;
	let centerX = 0;
	let centerY = 0;

	function redrawCanvas() {
		const width = canvas.clientWidth;
		const height = canvas.clientHeight;
		if (!width || !height) return;
		const ratio = window.devicePixelRatio;
		if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
		if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
		ctx.resetTransform();
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (fitting && viewport) {
			// Inset the drawing, not the canvas, so markers at the edges aren't clipped.
			scale = Math.min(
				Math.max(1, width - 2 * padding) / viewport.width,
				Math.max(1, height - 2 * padding) / viewport.height,
			);
		}
		level.value = `${Math.round(scale * 100)}%`;
		if (!geometry) return;

		ctx.scale(ratio, ratio);
		ctx.translate(width / 2, height / 2);
		ctx.scale(scale, scale);
		ctx.translate(-centerX, -centerY);
		drawCanvasGeometry(ctx, geometry, scale, {
			fill: fill.value,
			outline: outline.checked,
			endpoints: endpoints.checked,
			controls: controls.checked,
			accent: 'crimson',
			paper: 'white',
		});
	}

	function resetView(fit) {
		fitting = fit;
		scale = 1;
		centerX = viewport ? viewport.x + viewport.width / 2 : 0;
		centerY = viewport ? viewport.y + viewport.height / 2 : 0;
		redrawCanvas();
	}

	function zoom(factor, x = 0, y = 0) {
		fitting = false;
		const next = Math.max(0.01, Math.min(10000, scale * factor));
		// Keep the SVG coordinate under the pointer stationary.
		centerX += x * (1 / scale - 1 / next);
		centerY += y * (1 / scale - 1 / next);
		scale = next;
		redrawCanvas();
	}

	document.getElementById(`zoom-in${suffix}`).onclick = () => zoom(1.25);
	document.getElementById(`zoom-out${suffix}`).onclick = () => zoom(0.8);
	document.getElementById(`reset${suffix}`).onclick = () => resetView(false);
	document.getElementById(`fit${suffix}`).onclick = () => resetView(true);
	canvas.onwheel = (event) => {
		event.preventDefault();
		zoom(
			event.deltaY < 0 ? 1.15 : 1 / 1.15,
			event.offsetX - canvas.clientWidth / 2,
			event.offsetY - canvas.clientHeight / 2,
		);
	};

	let drag;
	canvas.onpointerdown = (event) => {
		if (!event.isPrimary || event.button !== 0) return;
		canvas.setPointerCapture(event.pointerId);
		drag = event;
	};
	canvas.onpointermove = (event) => {
		if (drag?.pointerId !== event.pointerId) return;
		fitting = false;
		centerX -= (event.clientX - drag.clientX) / scale;
		centerY -= (event.clientY - drag.clientY) / scale;
		drag = event;
		redrawCanvas();
	};
	canvas.onlostpointercapture = () => {
		drag = null;
	};

	views.push({ redrawCanvas, resetView });
	new ResizeObserver(redrawCanvas).observe(canvas);
	return (newGeometry, newViewport) => {
		geometry = newGeometry;
		viewport = newViewport;
		resetView(true);
	};
}
