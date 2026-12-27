// Starts the show, keeps it running, and gives the plain page back if anything goes wrong.
import { $, calm, frame, hasChosen, idle, nap } from "./util.js";
import { boot, canvas, drawn, gl, rehearse } from "./gpu.js";
import { FACES, cut, fontOf, rest } from "./glyphs.js";
import { learn } from "./say.js";
import { hand, hero, sections, world } from "./world.js";
import { inPlace, layout, readAgain, reading } from "./stage.js";
import { resettle } from "./crew.js";
import { freeze, quiet, settle, status, step, thaw } from "./show.js";
import { compose, density, paint } from "./paint.js";
import { forget, govern } from "./pace.js";
import { trace } from "./pen.js";
import { label, listen } from "./hands.js";
import { hush } from "./sound.js";
import { listenToLanguage } from "./language.js";

/** From here on this file answers for errors; before, it was the page itself (src/page.html). */
window.onerror = null;

let stopped = false;
/** Ends whatever the show listens to. */
const ears = new AbortController();
/** Something worth trying, that must not keep the plain page from coming back. */
function attempt(task) { try { return task(); } catch { return null; } }
/** The page as it is without scripts: everything the show has put or hidden goes. Whatever has gone wrong before, this cannot fail. */
function stop() {
	world.paused = stopped = true;
	const place = attempt(reading);
	attempt(() => hush(true));
	attempt(rest);
	ears.abort();
	for (const { el, title, canvas, caption } of sections) {
		canvas?.remove();
		caption?.remove();
		el.classList.remove("drawn");
		title.removeAttribute("style");
	}
	attempt(() => gl.getExtension("WEBGL_lose_context").loseContext());
	still();
	if (place && scrollY > 0) attempt(() => readAgain(place));
}
function giveUp(error) { stop(); throw error; }
/** The next pages of this visit are plain from the beginning (src/page.html). */
function plainFromNowOn() {
	try { sessionStorage.setItem("plain", "1"); } catch { /* storage is off: the next page finds out by itself */ }
}
/** This machine cannot keep up. */
function resign() { plainFromNowOn(); stop(); }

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

const LATE = Error("the show is not getting ready");
/** Fails with LATE if the first picture takes too long. A page in the background gets no graphics card, so there it does not count. */
async function overdue() {
	for (let waited = 0; waited < world.patience; waited += 250) do await nap(250); while (document.hidden);
	throw LATE;
}

/** Whatever a still picture depends on. */
const scene = () => [scrollY, innerWidth, innerHeight, hand.x, hand.y, world.word, world.quality, ...sections.map(s => [s.height, s.atlas ? !s.cutting : ""])].join();
/** With reduced motion nothing moves by itself: a picture equal to the last one is not drawn again. */
let last = "";
function changed() {
	if (!calm) { last = ""; return true; }
	const now = [world.active.id, world.sway.toFixed(3), scene()].join();
	return now !== last && (last = now, true);
}
/** Milliseconds after the last change: by then even the buttons that show to whoever scrolls back have gone. */
const DOZE = 6000;
let before = "", woken = 0;
/** With reduced motion, once nothing has happened for a while there is nothing to work out either. */
function dozing(now) {
	const then = before;
	before = calm ? scene() : "";
	if (!calm || before !== then || resized || world.restless) woken = now;
	return now - woken > DOZE;
}

let ahead = false;
/** The titles that are not on the screen get their letters cut one after the other, when the page has nothing better to do: also after another language, another size, or a lost card. */
async function cutAhead() {
	if (ahead || sections.every(s => s.sharp)) return;
	ahead = true;
	for (const s of sections) { await idle(); if (stopped) return; await cut(s); }
	ahead = false;
}

let resized = false;
/** Milliseconds between two pictures while the team only breathes. */
const REST = 28;
function run() {
	let then = performance.now();
	const loop = now => {
		if (stopped) return;
		cutAhead().catch(giveUp);
		if (world.paused) { then = now; requestAnimationFrame(loop); return; }
		try {
			if (dozing(now)) { then = now; requestAnimationFrame(loop); return; }
			if (resized) { resized = false; inPlace(layout); resettle(); }
			const resting = !calm && quiet();
			if (resting && now - then < REST) { requestAnimationFrame(loop); return; }
			step(Math.min(.05, Math.max(.001, (now - then) / 1000)));
			if (calm && world.restless) settle();
			if (changed()) { paint(resting); if (!resting && govern(now - then)) { resign(); return; } }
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
	const { signal } = ears;
	let width = innerWidth;
	addEventListener("resize", () => { if (innerWidth !== width || !touch.matches) resized = true; width = innerWidth; }, { signal });
	// the text can change height by itself: a translation, the reader's own spacing
	const heights = new ResizeObserver(() => { if (sections.some(s => s.el.clientHeight !== s.height)) resized = true; });
	for (const { el } of sections) heights.observe(el);
	signal.addEventListener("abort", () => heights.disconnect());
	let lost = false, patience;
	/** A page in the background gets no graphics card: only the time in front of the reader counts. */
	const wait = () => { clearTimeout(patience); if (lost && !document.hidden) patience = setTimeout(stop, PATIENCE); };
	document.addEventListener("visibilitychange", () => { forget(); hush(document.hidden || calm); wait(); }, { signal });
	// the visitor's own choice, made with the button, comes before that of the system
	matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", ({ matches }) => { if (!hasChosen()) { (matches ? freeze : thaw)(); label(); } }, { signal });
	// (whoever asks for high contrast wants to read: src/page.html)
	matchMedia("(forced-colors: active)").addEventListener("change", ({ matches }) => { if (matches) stop(); }, { signal });
	canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); world.paused = lost = true; wait(); }, { signal });
	canvas.addEventListener("webglcontextrestored", async () => {
		lost = false;
		wait();
		if (stopped) return;
		await boot().catch(giveUp);
		for (const s of sections) Object.assign(s, { atlas: null, sharp: false, grid: null, filled: "" });
		world.paused = false;
	}, { signal });
}

/** Milliseconds between two notes of the reader's place: browsers refuse a page that writes its history too often. */
const NOTE = 400;
/** Keeps the words being read with the page's place in the history, as soon as they change: once the page is going away it is too late. */
function remember() {
	let resting, moved = false;
	const note = () => {
		moved = false;
		history.replaceState(scrollY > 0 ? { reading: reading() } : null, "");
		resting = setTimeout(() => { resting = 0; if (moved) note(); }, NOTE);
	};
	addEventListener("scroll", () => { if (resting) moved = true; else note(); }, { passive: true });
}

async function start() {
	if (!gl) throw Error("no WebGL2");
	learn();
	let begin;
	// before anything that can take long: whoever is quick is not left without an answer
	listen(new Promise(done => { begin = done; }), ears.signal);
	// (letters that are late on a poor network say nothing about the machine: the next pages try again)
	await Promise.race([Promise.all(FACES.map(face => document.fonts.load(fontOf(20, face))).concat(document.fonts.load("500 20px 'Roboto Flex'"))), overdue()]);
	// the titles are about to change size: whoever came for a section stays at its beginning, whoever was reading stays at the same words
	const goal = location.hash && document.getElementById(location.hash.slice(1)), arrived = goal && Math.abs(goal.getBoundingClientRect().top) < 2;
	inPlace(layout);
	if (arrived) goal.scrollIntoView();
	// a page read before comes back at the height it had, but its titles were of another size then: go by the words
	const { type } = performance.getEntriesByType("navigation")[0] || {};
	if (history.state?.reading && type !== "navigate") readAgain(history.state.reading);
	remember();
	$(".status").textContent = status();
	watch();
	await trace(hero, Promise.race([prepare(), overdue()])).catch(error => {
		// (only here: when the picture is ready in time, the clock goes on by itself until it fails, and nobody listens)
		if (error === LATE) plainFromNowOn();
		throw error;
	});
	begin();
	listenToLanguage();
	run();
}
// unless the page has already decided for its plain self (src/page.html)
if (document.documentElement.classList.contains("js")) start().catch(giveUp);
