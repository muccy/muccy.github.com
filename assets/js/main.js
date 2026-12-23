// Starts the show, keeps it running, and gives the plain page back if anything goes wrong.
import { $, calm, frame, idle } from "./util.js";
import { boot, canvas, drawn, rehearse } from "./gpu.js";
import { FACES, cut, fontOf } from "./glyphs.js";
import { learn } from "./say.js";
import { hand, hero, sections, world } from "./world.js";
import { inPlace, layout } from "./stage.js";
import { resettle } from "./crew.js";
import { quiet, settle, status, step } from "./show.js";
import { compose, density, paint } from "./paint.js";
import { forget, govern } from "./pace.js";
import { trace } from "./pen.js";
import { listen } from "./hands.js";
import { hush } from "./sound.js";
import { listenToLanguage } from "./language.js";

/** From here on this file answers for errors; before, it was the page itself (src/page.html). */
window.onerror = null;

let stopped = false;
/** The page as it is without scripts: everything the show has put or hidden goes. */
function stop() {
	world.paused = stopped = true;
	hush(true);
	inPlace(() => {
		for (const { el, title, canvas, caption } of sections) {
			canvas?.remove();
			caption?.remove();
			el.classList.remove("drawn");
			title.removeAttribute("style");
		}
		still();
	});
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

/** With reduced motion nothing moves by itself: a picture equal to the last one is not drawn again. */
let last = "";
function changed() {
	if (!calm) return true;
	const now = [world.active.id, scrollY, innerWidth, innerHeight, hand.x, hand.y, world.sway.toFixed(3), world.word, world.quality, ...sections.map(s => s.atlas ? !s.cutting : "")].join();
	return now !== last && (last = now, true);
}

let resized = false;
/** Milliseconds between two pictures while the team only breathes. */
const REST = 28;
function run() {
	let then = performance.now();
	const loop = now => {
		if (stopped) return;
		if (world.paused) { then = now; requestAnimationFrame(loop); return; }
		try {
			if (resized) { resized = false; inPlace(layout); resettle(); }
			const resting = !calm && quiet();
			if (resting && now - then < REST) { requestAnimationFrame(loop); return; }
			step(Math.min(.05, Math.max(.001, (now - then) / 1000)));
			if (calm && world.restless) settle();
			if (changed()) { paint(); if (!resting && govern(now - then)) { stop(); return; } }
		} catch (error) { giveUp(error); }
		then = now;
		requestAnimationFrame(loop);
	};
	requestAnimationFrame(loop);
}

/** Milliseconds the browser has to give the graphics card back. */
const PATIENCE = 4000;
function watch() {
	// phones change the height while scrolling, when the address bar hides: that is no reason to lay the page out again
	const touch = matchMedia("(pointer: coarse)");
	let width = innerWidth;
	addEventListener("resize", () => { if (innerWidth !== width || !touch.matches) resized = true; width = innerWidth; });
	document.addEventListener("visibilitychange", () => { forget(); hush(document.hidden); });
	let lost;
	canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); world.paused = true; lost = setTimeout(stop, PATIENCE); });
	canvas.addEventListener("webglcontextrestored", async () => {
		clearTimeout(lost);
		if (stopped) return;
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
	const started = trace(hero, prepare());
	listen(started);
	await started;
	listenToLanguage();
	run();
	// the other sections get their letters cut one after the other, when the page has nothing better to do
	for (const s of sections) { await idle(); await cut(s); }
}
start().catch(giveUp);
