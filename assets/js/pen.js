// While the graphics card gets ready, a pen traces the first word on the same canvas, up to the very picture the show starts from.
import { calm, clamp, frame } from "./util.js";
import { fontOf } from "./glyphs.js";
import { density, resize, reveal } from "./paint.js";

/** This many letters are being traced at once. */
const HANDS = 7;
/** Nobody knows how long the wait is, so the pen slows down but never stops before the show is ready; then it ends at an even pace. */
const SLOW = 1.9, EVEN = .55, NEARLY = .985;

/** p from 0, blank paper, to 1, the whole word. */
function sketch(s, p) {
	const D = density(), { pen, letters } = s;
	resize(s, Math.round(s.w * D), Math.round(s.height * D));
	pen.setTransform(D, 0, 0, D, 0, 0);
	pen.fillStyle = getComputedStyle(s.el).backgroundColor;
	pen.fillRect(0, 0, s.w, s.height);
	pen.lineWidth = 1.7;
	pen.lineJoin = "round";
	pen.strokeStyle = getComputedStyle(document.body).color;
	pen.fillStyle = "rgb(255 255 255 / .42)";
	for (const [i, l] of letters.entries()) {
		const k = clamp((p * (letters.length + HANDS - 1) - i) / HANDS, 0, 1), x = l.X - l.hx + l.originX, y = l.Y - l.hy + l.originY, length = l.size * 5;
		pen.font = fontOf(l.size, l.face);
		pen.fillText(l.char, x, y);
		if (!k) continue;
		pen.setLineDash(k < 1 ? [length * k, length] : []);
		pen.strokeText(l.char, x, y);
	}
	pen.setTransform(1, 0, 0, 1, 0, 0);
	reveal(s);
}

/** Traces until "ready" is settled and the word is whole; fails if "ready" does. */
export async function trace(s, ready) {
	let p = calm ? 1 : 0, go = false, last = performance.now();
	const settled = () => { go = true; };
	ready.then(settled, settled);
	while (p < 1) {
		sketch(s, p);
		const now = await frame(), dt = clamp((now - last) / 1000, 0, .1);
		last = now;
		p = Math.min(go ? 1 : NEARLY, p + dt * (go ? EVEN : (1 - p) / SLOW));
	}
	sketch(s, 1);
	await ready;
}
