function tracePath(target, path) {
	let last;
	for (const [start, control1, control2, end] of path) {
		if (!last) {
			target.moveTo(start.x, start.y);
		} else if (last.x !== start.x || last.y !== start.y) {
			console.warn(
				`Discontinuous path: expected (${last.x}, ${last.y}), received (${start.x}, ${start.y})`
			);
			target.moveTo(start.x, start.y);
		}
		if (!control1 && !control2) {
			target.lineTo(end.x, end.y);
		} else {
			const a = control1 || start;
			const b = control2 || end;
			target.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y);
		}
		last = end;
	}
}

export function buildCanvasGeometry(paths) {
	// The parser splits compound paths. Apply the winding rule across all contours.
	const shape = new Path2D();
	const coloredPaths = [];
	let hue = Math.floor(Math.random() * 360);
	for (const path of paths) {
		const contour = new Path2D();
		const handles = new Path2D();
		const endpoints = [];
		const controls = [];
		tracePath(contour, path);
		shape.addPath(contour);
		const color = `hsl(${hue}, 75%, 32%)`;
		coloredPaths.push({ contour, color, handles, endpoints, controls });
		// Pick another of six evenly spaced hues, never repeating the previous one.
		hue = (hue + 60 * (1 + Math.floor(Math.random() * 5))) % 360;
		for (const [start, a, b, end] of path) {
			endpoints.push(start, end);
			if (a) {
				handles.moveTo(start.x, start.y);
				handles.lineTo(a.x, a.y);
				controls.push(a);
			}
			if (b) {
				handles.moveTo(end.x, end.y);
				handles.lineTo(b.x, b.y);
				controls.push(b);
			}
		}
	}
	return { shape, coloredPaths };
}

export function drawCanvasGeometry(ctx, geometry, scale, options) {
	const unit = 1 / scale;
	const colorByPath = options.fill === 'paths';
	ctx.lineWidth = unit;
	if (colorByPath) {
		ctx.globalAlpha = 0.5;
		for (const { contour, color } of geometry.coloredPaths) {
			ctx.fillStyle = color;
			ctx.fill(contour);
		}
		ctx.globalAlpha = 1;
	} else {
		ctx.fillStyle = 'black';
		ctx.fill(geometry.shape, options.fill);
	}

	// Keep overlays above all fills so overlapping paths don't tint them.
	if (!options.outline && !options.controls && !options.endpoints) return;
	for (const path of geometry.coloredPaths) {
		const accent = colorByPath ? path.color : options.accent;
		ctx.strokeStyle = accent;
		if (options.outline) ctx.stroke(path.contour);
		if (options.controls) {
			ctx.stroke(path.handles);
			ctx.fillStyle = options.paper;
			for (const { x, y } of path.controls) {
				ctx.fillRect(x - 2 * unit, y - 2 * unit, 4 * unit, 4 * unit);
				ctx.strokeRect(x - 2 * unit, y - 2 * unit, 4 * unit, 4 * unit);
			}
		}
		if (options.endpoints) {
			ctx.fillStyle = accent;
			for (const { x, y } of path.endpoints) {
				ctx.fillRect(x - 2.5 * unit, y - 2.5 * unit, 5 * unit, 5 * unit);
			}
		}
	}
}
