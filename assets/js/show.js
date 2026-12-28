// One instant of the whole show: where the reader is, which look each section wears, what the team is doing.
import { $, calm, clamp, ease, setCalm, toward, wide } from "./util.js";
import { GLASS, arrivalYear } from "./looks.js";
import { say } from "./say.js";
import { TEAM, hand, hero, lettersOut, membersOut, missing, sections, release, team, world } from "./world.js";
import { inPlace, layout, turn } from "./stage.js";
import { moveLetter, shreds, strike } from "./letters.js";
import { moveCube, pushApart } from "./cubes.js";
import { PARTY, lineUp, moveWorker, resettle, summon } from "./crew.js";
import { moveObject } from "./acts.js";
import { hush } from "./sound.js";

/** The physics goes in steps of at most this, however slow the screen is. */
const STEP = .0085;
let scrolled = 0, back = false, moved = 0;
const counter = $(".status"), dock = $(".dock");

/** Everything the front passes between a and b rings and jumps. */
function ring(s, a, b) {
	const passed = x => x > a && x <= b;
	for (const l of s.letters) if (passed(l.X) && l.st === "set") strike(s, l, .8, true);
	for (const m of team) if (m.sec === s && passed(m.x) && m.y === m.ground && m.st !== "run" && m.st !== "climb") m.vy = -s.unit * 4.4;
}

/** Seconds each look stays before the next one comes: long enough for its line to be read while the object is built. */
const pauseOf = s => s.shown ? 1.6 : 0;
/** Which look a section should have reached: the first when it arrives, the others once its object is built. Scrolling back undoes it. */
function choose(s, top, dt) {
	const n = s.looks.length;
	let want = top < .7 ? 1 : 0;
	if (want && s.built) s.ready = true;
	if (want && s.ready) for (let k = 2; k <= n; k++) if (top < .44 - .2 * (k - 1) / (n - 1)) want = k;
	s.since += dt;
	if (want > s.shown && s.since > pauseOf(s) || want < s.shown && s.since > .3) {
		s.shown += Math.sign(want - s.shown);
		s.since = 0;
	}
}
/** How far across the section the front of a look has come. */
const frontOf = (s, j) => ease(s.wipe[j]) * s.w * 1.002;
/** The line that dates the look it stands on; a section that only knows today's needs none. */
function date(s) {
	const arrived = s.wipe.filter((_, j) => frontOf(s, j) > s.dated).length, look = s.looks[arrived - 1], silent = !arrived || s.looks[0] === GLASS;
	s.caption.classList.toggle("on", !silent);
	if (silent) return;
	const line = look === GLASS ? say("era_today") : arrived === 1 ? say("era", Math.floor(s.from)) : say("era_from", arrivalYear(look));
	if (s.caption.textContent !== line) s.caption.textContent = line;
}
/** Moves the front of each look, and works out how far each one covers the section. */
function wipe(s, dt) {
	let edge = 0;
	s.edges = [0, 0, 0, 0];
	for (let j = s.looks.length - 1; j >= 0; j--) {
		const before = frontOf(s, j);
		s.wipe[j] = clamp(s.wipe[j] + (j < s.shown ? dt : -dt) / .85, 0, 1);
		const now = frontOf(s, j);
		if (now > before && j && s === world.active) ring(s, before, now);
		edge = Math.max(edge, now);
		for (let look = 0; look < s.looks[j]; look++) s.edges[look] = Math.max(s.edges[look], edge);
	}
}

/** What the hero is still waiting for, in words; a team at work in another section is no news. */
export function status() {
	if (calm) return say("done_still");
	const letters = lettersOut(hero), members = world.active === hero ? membersOut(hero) : 0;
	return letters ? say("letters_to_inflate", letters) : members ? say("team_up", TEAM - members) : say("done");
}

function look(dt) {
	let best = null, closest = Infinity;
	for (const s of sections) {
		s.rect = s.el.getBoundingClientRect();
		s.visible = s.rect.bottom > 0 && s.rect.top < innerHeight;
		s.nearby = s.rect.bottom > -innerHeight && s.rect.top < 2 * innerHeight;
		const far = s.visible ? Math.abs(s.rect.top + s.floor - 80 - innerHeight * .5) : 1e9;
		if (far < closest) { closest = far; best = s; }
		if (s.hero) {
			// the lamps of the studio come on
			s.dawn = Math.min(1, s.dawn + dt / 1.2);
			s.edges = [1e6, 1e6, 1e6, 1e6];
		} else {
			if (!calm) choose(s, s.rect.top / innerHeight, dt);
			date(s);
			wipe(s, dt);
		}
	}
	if (best !== world.active) world.restless = true;
	world.active = best;
}
/** Shipped: everybody cheers, and one wave runs through the word, letters and team together. */
function finish(s) {
	const done = !missing(s);
	if (done && !s.built) {
		// (with nothing moving, arms in the air would stay there, and the wave would wait to run, out of sight, until things move again)
		if (!calm) { s.wave = s.looks.length < 2 ? .001 : 0; s.party = PARTY; lineUp(s); }
		s.since = Math.max(s.since, .9);
	}
	s.built = done;
}
/** The party goes on to its end even where the reader has just left. */
function celebrate(s, dt) {
	s.party -= dt;
	if (!s.wave || calm) return;
	const front = () => (s.wave - .35) / .9 * s.w, before = front();
	s.wave += dt;
	ring(s, before, front());
	if (front() > s.w * 1.05) s.wave = 0;
}

/** Seconds the buttons stay after that, where they have no strip of their own. */
const LINGER = 5;
/** The page has just scrolled upwards. */
function goingBack() {
	const { top } = hero.rect;
	if (Math.abs(top - scrolled) > 4) { back = top > scrolled; scrolled = top; moved = world.time; }
	return back && world.time - moved < LINGER;
}

/** Whether the buttons would stand over words. */
function covering() {
	const a = dock.getBoundingClientRect();
	return sections.some(s => s.visible && [...s.el.querySelectorAll(".body :is(h3, small, p, li, dt, dd, .mail)")].some(text => {
		const b = text.getBoundingClientRect();
		return b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
	}));
}
/** Beside the text they are always there (site.css); on narrower screens they show to whoever scrolls back, where they cover nothing. */
const docked = () => hero.rect.bottom < innerHeight * .4 && (wide() || goingBack() && !covering());

/** Nothing on the screen moves but the breath of the team: half the pictures are enough. */
export const quiet = () => sections.every(s => !s.visible || (s.built || s !== world.active) && s.act === null && s.party <= 0 && !s.wave && s.dawn === 1 && s.wipe.every(k => k === 0 || k === 1))
	&& team.every(m => m.run < .05) && still() > .4;
let from = "", since = 0;
/** For how many seconds neither the page nor the hand has moved. */
function still() {
	const now = [scrollY, hand.x, hand.y].join();
	if (now !== from) { from = now; since = world.time; }
	return world.time - since;
}

export function step(dt) {
	world.time += dt;
	world.dt = dt;
	look(dt);
	const { active } = world, n = Math.ceil(dt / STEP), q = dt / n;
	for (let i = 0; i < n; i++) {
		summon(active);
		for (const m of team) moveWorker(m, q);
		for (const s of sections) if (s.visible || s === active) {
			for (const l of s.letters) moveLetter(s, l, q);
			for (const b of s.cubes) moveCube(s, b, q);
			if (s.pause > 0) s.pause -= q;
		}
	}
	for (const shred of shreds) shred.t += dt / .4;
	while (shreds[0]?.t > 1) shreds.shift();
	for (const s of sections) if (s.cubes.length && s.nearby) { s.yaw = turn(s); moveObject(s, s.visible ? dt : 0, s.yaw); pushApart(s, dt); }
	finish(active);
	for (const s of sections) celebrate(s, dt);
	const text = status();
	if (counter.textContent !== text) counter.textContent = text;
	dock.classList.toggle("on", docked());
	if (!calm) world.sway += (clamp((hand.x / innerWidth - .5) * 2, -1, 1) - world.sway) * toward(4, dt);
}

/** With reduced motion everybody is found in place: what they do to get there happens at once, unseen. */
export function settle() {
	const { time } = world;
	const pending = () => world.active.party > 0 || team.some(m => m.st === "leave" || m.wait >= 0), places = () => team.map(m => [m.sec.id, m.x, m.y, m.arms].map(v => v.toFixed?.(1) ?? v)).join();
	// three seconds at most, and no longer than it takes: a slow phone does this at every section
	for (let i = 0, same = 0, now = ""; i < 180 && same < 12; i++) {
		step(1 / 60);
		const then = now;
		now = places();
		same = now === then && !pending() ? same + 1 : 0;
	}
	world.time = time;
	world.restless = false;
}

const RESTING = { st: "set", by: null, z: 0, rx: 0, ry: 0, rz: 0, flash: 0 };
/** Nothing moves by itself any more: whatever was going on is found done, and everybody in place. */
export function freeze() {
	setCalm(true);
	shreds.length = 0;
	world.sway = 0;
	for (const s of sections) {
		Object.assign(s, { act: null, party: 0, wave: 0, pause: 0, dawn: 1, shown: s.looks.length });
		s.wipe.fill(1);
		for (const l of s.letters) Object.assign(l, RESTING, { x: l.X, y: l.Y, k: 1, to: 1, swelling: 0, slot: 0, empty: 0, shear: 0, shearing: 0, squash: 0, squashing: 0 });
		for (const b of s.cubes) Object.assign(b, RESTING);
	}
	for (const m of team) { release(m); m.sec = hero; }
	inPlace(layout);
	resettle();
	hush(true);
}
/** Everything goes on from where it is. */
export function thaw() {
	setCalm(false);
	resettle();
	hush(false);
}
