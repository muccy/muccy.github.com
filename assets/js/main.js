// Starts the show, keeps it running, and gives the plain page back if anything goes wrong.
import { $, calm, frame, idle } from "./util.js";
import { boot, canvas, drawn, rehearse } from "./gpu.js";
import { FACES, cut, fontOf } from "./glyphs.js";
import { learn } from "./say.js";
import { hand, hero, sections, world } from "./world.js";
import { layout } from "./stage.js";
import { status, step } from "./show.js";
import { compose, density, paint } from "./paint.js";
import { trace } from "./pen.js";
import { listen } from "./hands.js";
import { listenToLanguage } from "./language.js";

/** The page as it is without scripts: everything the show has put or hidden goes. */
function stop() {
	world.paused = true;
	for (const { el, title, canvas, caption } of sections) {
		canvas?.remove();
		caption?.remove();
		el.classList.remove("drawn");
		title.removeAttribute("style");
	}
	still();
}
function giveUp(error) { stop(); throw error; }

/** The first picture, ready to be shown at once. */
async function prepare() {
	// the pen is on the screen before the graphics card gets its work: some browsers show nothing new while they compile
	await frame();
	await frame();
	const letters = cut(hero);
	await rehearse();
	await boot();
	await letters;
	step(.001);
	compose(hero, density());
	await drawn();
}

/**
 * On a machine that cannot keep up the pictures get coarser, unless that does not help: a browser may be saving power.
 * Where even that is a slide show, usually for want of a graphics card, the plain page is better. Times are milliseconds per picture.
 */
const SLOW = 24, HOPELESS = 180, COARSEST = .5;
const SAMPLE = { pictures: 45, time: 1500 };
let sum = 0, count = 0, before = 0, kept = 1, settled = false;
function govern(ms) {
	// longer than this the visitor was somewhere else
	if (settled || ms > 2000) return;
	sum += ms;
	if (++count < SAMPLE.pictures && sum < SAMPLE.time) return;
	const mean = sum / count, useless = before && mean > before * .92;
	sum = count = 0;
	before = 0;
	if (useless) { world.quality = kept; settled = true; }
	if (mean > HOPELESS && (settled || world.quality === COARSEST)) { stop(); return; }
	if (settled || mean < SLOW || world.quality === COARSEST) return;
	before = mean;
	kept = world.quality;
	world.quality = Math.max(COARSEST, kept * .8);
}

/** With reduced motion nothing moves by itself: a picture equal to the last one is not drawn again. */
let last = "";
function changed() {
	if (!calm) return true;
	const now = [scrollY, innerWidth, innerHeight, hand.x, hand.y, world.sway.toFixed(3), world.word, world.quality, ...sections.map(s => s.atlas ? !s.cutting : "")].join();
	return now !== last && (last = now, true);
}

let resized = false;
function run() {
	let then = performance.now();
	const loop = now => {
		if (world.paused) { then = now; requestAnimationFrame(loop); return; }
		try {
			if (resized) { resized = false; layout(); }
			step(Math.min(.05, Math.max(.001, (now - then) / 1000)));
			if (changed()) { paint(); govern(now - then); }
		} catch (error) { giveUp(error); }
		then = now;
		requestAnimationFrame(loop);
	};
	requestAnimationFrame(loop);
}

function watch() {
	// phones change the height while scrolling, when the address bar hides: that is no reason to lay the page out again
	const touch = matchMedia("(pointer: coarse)");
	let width = innerWidth;
	addEventListener("resize", () => { if (innerWidth !== width || !touch.matches) resized = true; width = innerWidth; });
	canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); world.paused = true; });
	canvas.addEventListener("webglcontextrestored", async () => {
		await boot().catch(giveUp);
		for (const s of sections) Object.assign(s, { atlas: null, sharp: false, grid: null, filled: "" });
		world.paused = false;
	});
}

async function start() {
	learn();
	await Promise.all(FACES.map(face => document.fonts.load(fontOf(20, face))).concat(document.fonts.load("500 20px 'Roboto Flex'")));
	layout();
	$(".status").textContent = status();
	// the titles have just changed size: whoever came for a section is taken there again
	if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
	watch();
	listenToLanguage();
	await trace(hero, prepare());
	listen();
	run();
	// the other sections get their letters cut one after the other, when the page has nothing better to do
	for (const s of sections) { await idle(); await cut(s); }
}
start().catch(giveUp);
