// From a word to solid letters: which cut of the face fills the box, and how thick each letter is at every point.
import { clamp, narrow, thread } from "./util.js";
import { gl, stamp, texture } from "./gpu.js";

/** Roboto Flex Black, from the widest cut to the narrowest: a wider one looks stretched. */
export const FACES = ["Black 105", "Black 80", "Black 60", "Black 40", "Black 32", "Black 25"];
/** These are for the first title on phones, which would otherwise be low. */
const NARROWEST = new Set(["Black 32", "Black 25"]);
const ruler = document.createElement("canvas").getContext("2d");
const TAIL = /[gjpqyQ,]/, STEM = /[bdfhijklt\p{Lu}\d]/u;
/** From one line to the next, in letter sizes: more when a tail could run into the line below, and some air when it could seem one bar with a stem of it. */
const leading = lines => Math.max(...lines.map((line, i) => i === lines.length - 1 || !TAIL.test(line) ? .86 : STEM.test(lines[i + 1]) ? 1.05 : 1));
export const fontOf = (size, face) => `${size}px "${face}"`;

/** The hook of an f would touch the dot after it once both are solid: room for each such pair, in letter sizes. */
const HOOK = .025;
/** The narrow letters are solid and close, and in one flat colour they would become one: some air after each, in letter sizes. */
const AIR = { "Black 60": .012, "Black 40": .016, "Black 32": .016, "Black 25": .016 };
/** Where height decides the size of the narrowest letters, the width that is left parts them a little more: this much at most, in letter sizes. */
const MORE_AIR = .02;
/** What a text gets besides its own width. */
const extra = (text, face, more = 0) => (text.match(/f(?=[ij])/g) || []).length * HOOK + (text.length - 1) * ((AIR[face] || 0) + more);

/** The lines of a title share one letter width and one size: the cut that covers the most of the box, and no bigger than "most"; ink is the area it covers. */
export function fit(lines, width, height, { most = Infinity, tight = false } = {}) {
	const low = tight && narrow();
	let best = null;
	// in the narrowest cuts only light tells the letters apart; on phones height is worth a little width
	for (const face of FACES) {
		if (!low && NARROWEST.has(face)) continue;
		ruler.font = fontOf(100, face);
		const widths = lines.map(line => ruler.measureText(line).width + extra(line, face) * 100), longest = Math.max(...widths);
		const size = Math.min(width / longest * 100, height / lines.length / leading(lines), most);
		const ink = size * size * widths.reduce((a, b) => a + b);
		if (!best || ink > best.ink * (low ? .96 : 1.02)) best = { face, size, ink, more: NARROWEST.has(face) ? clamp((width / size - longest / 100) / (Math.max(...lines.map(line => line.length)) - 1), 0, MORE_AIR) : 0 };
	}
	return best;
}

/** Splits words over n lines as evenly as possible. */
export function balance(words, n) {
	if (n === 1) return [words.join(" ")];
	let best = null;
	for (let i = 1; i <= words.length - n + 1; i++) {
		const lines = [words.slice(0, i).join(" "), ...balance(words.slice(i), n - 1)], longest = Math.max(...lines.map(line => line.length));
		if (!best || longest < best.longest) best = { lines, longest };
	}
	return best.lines;
}

/** Lays the lines out and returns one letter per glyph, in reading order: X, Y the centre, hx, hy half its box, bottom where its ink ends. */
export function typeset(lines, width, height, left, top, limits) {
	const { face, size, more } = fit(lines, width, height, limits), letters = [], pad = size * .05 + 9, step = leading(lines);
	ruler.font = fontOf(size, face);
	for (const [row, line] of lines.entries()) {
		// every line begins where its ink does: an F has more air on its left than a T
		const base = top + size * (row * step + .74), start = left + ruler.measureText(line[0]).actualBoundingBoxLeft;
		[...line].forEach((char, i, chars) => {
			if (char === " ") return;
			const m = ruler.measureText(char), so = chars.slice(0, i + 1).join(""), x = start + ruler.measureText(so).width - m.width + extra(so, face, more) * size;
			const x0 = x - m.actualBoundingBoxLeft, x1 = x + m.actualBoundingBoxRight, y0 = base - m.actualBoundingBoxAscent, y1 = base + m.actualBoundingBoxDescent;
			letters.push({
				char, face, size, pad, row,
				hx: (x1 - x0) / 2 + pad, hy: (y1 - y0) / 2 + pad,
				originX: x - x0 + pad, originY: base - y0 + pad,
				X: (x0 + x1) / 2, Y: (y0 + y1) / 2, bottom: y1,
			});
		});
	}
	return { letters, bottom: Math.max(...letters.map(l => l.bottom)) };
}

/* ---------- in a worker: from the glyphs' coverage to distance (px) and height ---------- */

/** Exact squared distance transform of one row or column (Felzenszwalb and Huttenlocher). */
function distanceLine(field, n, start, step, v, z, g) {
	for (let i = 0; i < n; i++) g[i] = field[start + i * step];
	v[0] = 0; z[0] = -1e20; z[1] = 1e20;
	for (let i = 1, k = 0, x; i < n; i++) {
		do { const r = v[k]; x = (g[i] - g[r] + i * i - r * r) / (i - r) / 2; } while (x <= z[k] && --k > -1);
		k++; v[k] = i; z[k] = x; z[k + 1] = 1e20;
	}
	for (let i = 0, k = 0; i < n; i++) {
		while (z[k + 1] < i) k++;
		const r = v[k];
		field[start + i * step] = g[r] + (i - r) * (i - r);
	}
}
function distances(field, w, h) {
	const m = Math.max(w, h), v = new Uint16Array(m), z = new Float64Array(m + 1), g = new Float64Array(m);
	for (let x = 0; x < w; x++) distanceLine(field, h, x, w, v, z, g);
	for (let y = 0; y < h; y++) distanceLine(field, w, y * w, 1, v, z, g);
}
/** Two floats per pixel: distance from the outline (negative inside), and the height of a membrane blown up inside it. k is pixels per CSS pixel. */
function solid(pixels, W, H, k) {
	const n = W * H, inside = new Float64Array(n), outside = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		const v = pixels[i * 4 + 3] / 255;
		outside[i] = v >= 1 ? 0 : v <= 0 ? 1e20 : Math.max(0, .5 - v) ** 2;
		inside[i] = v >= 1 ? 1e20 : v <= 0 ? 0 : Math.max(0, v - .5) ** 2;
	}
	distances(outside, W, H);
	distances(inside, W, H);
	// the membrane is solved at half the size: it is smooth, and nobody sees the difference
	const w = W >> 1, h = H >> 1, z = new Float32Array(w * h), found = [];
	for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
		const d = Math.sqrt(inside[(y * 2 + 1) * W + x * 2 + 1]);
		if (d > .6) { const i = y * w + x; z[i] = d * d * .32 + d * 1.2; found.push(i); }
	}
	const cells = Int32Array.from(found);
	for (let round = 0; round < 70; round++) {
		const relax = round < 8 ? 1.3 : 1.82;
		for (let j = 0; j < cells.length; j++) { const i = cells[j]; z[i] += relax * ((z[i - 1] + z[i + 1] + z[i - w] + z[i + w] + 4) * .25 - z[i]); }
	}
	// its edge is a staircase of cells, and glass makes every step seen: smooth it out
	for (let pass = 0; pass < 2; pass++) for (const step of [1, w]) {
		const was = z.slice();
		for (let i = step; i < z.length - step; i++) z[i] = (was[i - step] + 2 * was[i] + was[i + step]) / 4;
	}
	const out = new Float32Array(n * 2);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const i = y * W + x, fx = clamp((x - .5) / 2, 0, w - 1.01), fy = clamp((y - .5) / 2, 0, h - 1.01), xi = fx | 0, yi = fy | 0, ax = fx - xi, ay = fy - yi, m = yi * w + xi;
		out[i * 2] = (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) / k;
		out[i * 2 + 1] = Math.max(0, ((z[m] * (1 - ax) + z[m + 1] * ax) * (1 - ay) + (z[m + w] * (1 - ax) + z[m + w + 1] * ax) * ay) / (k * k));
	}
	return out;
}

const orders = [];
let mill;
/** One order at a time, answered in the order they came. */
function grind(pixels, W, H, k) {
	if (!mill) {
		mill = thread(`const clamp = ${clamp}; ${distanceLine} ${distances} ${solid}
			onmessage = ({ data }) => { const out = solid(...data); postMessage(out, [out.buffer]); }`);
		mill.onmessage = e => orders.shift().done(e.data);
		mill.onerror = () => { for (const { fail } of orders.splice(0)) fail(Error("no letters")); };
	}
	const answer = new Promise((done, fail) => orders.push({ done, fail }));
	mill.postMessage([pixels, W, H, k], [pixels.buffer]);
	return answer;
}

/** No more letters will be asked for. */
export function rest() { mill?.terminate(); }

/**
 * Cuts a section's letters at their current size, in reading order. A new word that has to be blown up gets each letter as soon as it is cut
 * ("atlas" says where it is); all the others go to the card together, which costs it one interruption, and until then an old cut is used, stretched.
 */
export async function cut(s) {
	if (s.cutting || s.sharp) return;
	s.cutting = s.sharp = true;
	const { letters } = s, k = clamp((devicePixelRatio || 1) * 1.1, 1.4, 2), W = 2048, cells = [];
	let x = 0, y = 0, row = 0;
	for (const l of letters) {
		const w = Math.ceil(l.hx * 2 * k), h = Math.ceil(l.hy * 2 * k);
		if (x + w > W) { x = 0; y += row; row = 0; }
		cells.push([x, y, w, h]);
		x += w;
		row = Math.max(row, h);
	}
	const H = y + row, sheet = texture(W, H, null), eager = s.hero && !s.atlas, done = [], places = cells.map(([x, y, w, h]) => [(x + .5) / W, (y + .5) / H, (x + w - .5) / W, (y + h - .5) / H]);
	if (eager) { s.atlas = sheet; for (const l of letters) l.atlas = null; }
	const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	// all ordered at once, so that a busy page does not keep the worker waiting
	const cuts = letters.map((l, i) => {
		const [, , w, h] = cells[i];
		Object.assign(pen.canvas, { width: w, height: h });
		pen.setTransform(k, 0, 0, k, 0, 0);
		pen.font = fontOf(l.size, l.face);
		pen.fillText(l.char, l.originX, l.originY);
		return grind(pen.getImageData(0, 0, w, h).data, w, h, k);
	});
	// if the worker fails they all fail, and the first one has already said so
	Promise.all(cuts).catch(() => {});
	for (const [i, l] of letters.entries()) {
		const [x, y, w, h] = cells[i], data = await cuts[i];
		// another word or another size has been asked for, or the card has been lost (asking the card itself would wait for all it has to draw)
		if (s.letters !== letters || !s.sharp) {
			if (s.atlas !== sheet) gl.deleteTexture(sheet);
			s.cutting = false;
			return;
		}
		if (eager) { stamp(sheet, x, y, w, h, data); l.atlas = places[i]; } else done.push([x, y, w, h, data]);
	}
	s.cutting = false;
	if (eager) return;
	for (const part of done) stamp(sheet, ...part);
	gl.deleteTexture(s.atlas);
	s.atlas = sheet;
	for (const [i, l] of letters.entries()) l.atlas = places[i];
}
