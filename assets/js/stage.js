// Where everything goes: title, room for the team, the object and its cubes. Runs again whenever the size, the language or the word changes.
import { $, calm, clamp, narrow } from "./util.js";
import { ZERO, gl } from "./gpu.js";
import { balance, fit, typeset } from "./glyphs.js";
import { COLOURS, THINGS, TURNED } from "./things.js";
import { DISTANCE, EYE, crewOf, hero, release, sections, team, world } from "./world.js";

/** Formations of fifteen: [x, level] of each worker, in workers; the lower levels come first. */
const levels = (n, row) => Array.from({ length: n }, (_, level) => row(level).map(x => [x, level])).flat();
const FORMATIONS = [
	/* pyramid */ levels(5, level => Array.from({ length: 5 - level }, (_, i) => i - (4 - level) / 2)),
	/* stairs */ levels(5, level => [0, 1, 2, 3, 4].slice(level).map(x => x - 2)),
	/* towers */ levels(5, () => [-1.6, 0, 1.6]),
	/* gate */ [...levels(4, () => [-2, 2]), [-2, 4], [2, 4], [-1.2, 4.35], [1.2, 4.35], [-.4, 4.6], [.4, 4.6], [0, 0]],
];
export const formationOf = s => FORMATIONS[s.formation % FORMATIONS.length];
/** Centre of a place in the formation, and how high its feet are. */
export const placeOf = (s, [x, level]) => ({ x: (s.stage.x0 + s.stage.x1) / 2 + x * s.unit * .98, y: -level * s.unit * .8 });

const NOTES = [50, 55, 47, 52, 45, 50, 55, 47, 50], SCALE = [0, 2, 4, 7, 9];
/** A title climbs a pentatonic scale from its section's own note, at most three octaves whatever its length. */
function pitch(s, i, n) {
	const step = Math.round(i * Math.min(1, 14 / Math.max(1, n - 1)));
	return NOTES[s.n % NOTES.length] + SCALE[step % 5] + 12 * Math.floor(step / 5);
}

const gutterOf = s => parseFloat(getComputedStyle(s.title).paddingLeft);
/** Height the floor needs below the letters' feet for the team to walk on. */
const depth = s => { const z = s.unit * 2.65; return EYE * z / (DISTANCE - z) + 10; };

/** The stage is where the team works: under the hero's word, beside a job's title on wide screens, under it on a phone. */
function setStage(s, gutter) {
	const small = narrow(), wide = s.w - 2 * gutter, beside = !s.hero && !small;
	const height = innerHeight * (s.hero ? small ? .21 : .32 : small ? .27 : .37), width = beside ? wide * .36 : small ? wide : wide * .8;
	const x1 = beside ? s.w - gutter : s.w / 2 + width / 2;
	s.stage = { height, beside, x0: x1 - width, x1 };
	s.unit = s.hero ? clamp(Math.min(height / 4.85, width / 5.2), 28, 96) : clamp(innerHeight * .078, 38, 72);
}
/** Height left for the hero's word once the team and the text have theirs. */
const roomForWord = top => clamp(innerHeight - top - depth(hero) - $(".low").offsetHeight - 24 - hero.stage.height, 110, innerHeight * (narrow() ? .38 : .47));

/**
 * Lays out a section's title. The same text at another size keeps its letters, whatever they are doing.
 * typed: the visitor's word, which goes where the title has already made room. measure: only make room.
 */
function setTitle(s, lines, { typed = false, measure = false } = {}) {
	const gutter = gutterOf(s);
	setStage(s, gutter);
	const { stage } = s, top = s.title.offsetTop, width = stage.beside ? (innerWidth - 2 * gutter) * .61 : innerWidth - 2 * gutter;
	const { letters, bottom } = typeset(lines, width, s.hero ? roomForWord(top) : innerHeight * (narrow() ? .30 : .42), gutter, top);
	if (!typed) {
		s.floor = (stage.beside ? Math.max(bottom, top + stage.height) : bottom + 14 + stage.height) + 2;
		s.title.style.height = s.floor - top + 2 + "px";
		s.title.style.marginBottom = depth(s) + 10 + "px";
		s.base = bottom;
	}
	if (measure) return;
	s.sharp = false;
	const down = (stage.beside ? s.floor - 2 : s.base) - bottom;
	for (const l of letters) { l.Y += down; l.bottom += down; l.thick = l.size * .085; }
	s.titleTop = Math.min(...letters.map(l => l.Y - l.hy + l.pad));
	s.titleBottom = bottom + down;
	const text = list => list.map(l => l.char).join("");
	if (text(s.letters) === text(letters)) {
		for (const [i, l] of s.letters.entries()) {
			Object.assign(l, letters[i]);
			if (l.st === "set") { l.x = l.X; l.y = l.Y; }
		}
		return;
	}
	gl.deleteTexture(s.atlas);
	s.atlas = null;
	// the hero's letters have to be blown up; the others are already there. k is how full a letter is, "to" how full it is getting
	const full = !s.hero || calm || s.built ? 1 : 0;
	s.letters = letters.map((l, i) => Object.assign(l, {
		i, atlas: ZERO, st: full ? "set" : "spec", x: l.X, y: l.Y, z: 0, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wz: 0,
		shear: 0, shearing: 0, squash: 0, squashing: 0, flash: 0, slot: full ? 0 : 1, air: s.hero, k: full, to: full, swelling: 0, rest: 0,
		midi: pitch(s, i, letters.length),
	}));
	s.wave = 0;
	crewOf(s).forEach(release);
	if (calm) s.ribbon = 1;
}

/* ---------- the object ---------- */

/** The object idles on a slow turntable, so its solid sides show. */
export const turn = s => TURNED[s.id] + (calm ? 0 : .22 * Math.sin(world.time * .5 + s.n));
/** Where a cube belongs right now, on the turntable. */
export function seat(s, b) {
	const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
	return [s.stage.cx + b.X * c + b.Z * n, b.Y, s.stage.z + b.Z * c - b.X * n];
}
/** Gives every cube of the section's object its place, bottom row first. */
function setThing(s) {
	const { stage } = s, cells = THINGS[s.id](), was = s.cubes, most = i => Math.max(...cells.map(cell => Math.abs(cell[i]))) + .5;
	const X = most(0), Z = most(2), high = Math.max(...cells.map(cell => cell[1])) + 1, c = Math.cos(TURNED[s.id]), n = Math.abs(Math.sin(TURNED[s.id]));
	const wide = 2 * (X * c + Z * n), deep = X * n + Z * c, unit = Math.min((stage.x1 - stage.x0) / wide, stage.height / (high + deep * .62), innerHeight * .052);
	const middle = (stage.x0 + stage.x1) / 2;
	stage.cx = stage.beside ? Math.min(stage.x1 - wide * unit / 2, middle + wide * unit * .1) : middle;
	stage.radius = deep * unit;
	stage.z = s.unit * .45 - stage.radius;
	s.cube = unit * .485;
	const full = new Set(cells.map(cell => cell.slice(0, 3).join())), taken = (...cell) => full.has(cell.join());
	s.cubes = cells.map(([x, y, z, colour]) => ({
		st: "spec", by: null, X: x * unit, Y: s.floor - unit * (y + .5), Z: z * unit, level: y,
		x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wz: 0, flash: 0, rest: 0, tint: COLOURS.indexOf(colour),
		/** only the cubes that would show from the front or above are in the drawing */
		inPlan: !(taken(x, y, z + 1) && taken(x, y + 1, z)),
	})).sort((a, b) => a.level - b.level || a.Z - b.Z);
	s.yaw = turn(s);
	if (was.length) {
		for (const [i, b] of was.entries()) { const { X, Y, Z } = s.cubes[i]; Object.assign(b, { X, Y, Z }); }
		s.cubes = was;
	} else if (calm) for (const b of s.cubes) b.st = "set";
}

/* ---------- the whole page ---------- */

/** After a change of size, whoever stands in the formation is moved to where that place is now. */
function regroup() {
	const formation = formationOf(hero);
	for (const m of crewOf(hero)) if (m.st === "on") {
		const { x, y } = placeOf(hero, formation[m.spot]);
		Object.assign(m, { x, z: hero.unit, y, ground: y, climbing: null });
	}
}
/** With reduced motion the team stands already in place. */
function pose() {
	for (const m of team) {
		const place = FORMATIONS[0][m.i], { x, y } = placeOf(hero, place);
		Object.assign(m, { st: "on", spot: m.i, level: place[1], x, y, ground: y, z: hero.unit });
	}
}
/** What a title says and how it breaks, from the page. */
function linesOf(s) {
	const { narrow: other } = s.title.dataset;
	return narrow() && other ? other.split("|") : [...s.title.children].map(line => line.textContent.trim());
}
function canvasFor(s) {
	s.canvas = document.createElement("canvas");
	s.canvas.setAttribute("aria-hidden", "true");
	s.el.prepend(s.canvas);
	s.pen = s.canvas.getContext("2d", { alpha: false });
	s.wipe = s.looks.map(() => 0);
	if (calm) { s.shown = s.looks.length; s.wipe.fill(1); }
	s.caption = document.createElement("p");
	s.caption.className = "era";
	s.caption.setAttribute("aria-hidden", "true");
	s.el.append(s.caption);
}

export function layout() {
	for (const s of sections) {
		s.title.style.height = "";
		s.w = s.el.clientWidth;
		setTitle(s, linesOf(s), { measure: s.hero && world.word !== null });
		if (!s.hero) setThing(s);
		if (!s.canvas) canvasFor(s);
	}
	regroup();
	for (const s of sections) s.height = s.el.clientHeight;
	if (world.word !== null) setWord(world.word);
	else if (calm) pose();
}

/** Asks the team for another word, over one to three lines, whichever makes it biggest; null gives the title back. */
export function setWord(text) {
	world.word = text;
	setTitle(hero, text === null ? linesOf(hero) : breakWord(text), { typed: text !== null });
	if (calm) pose();
}
function breakWord(text) {
	const words = text.split(" "), width = innerWidth - 2 * gutterOf(hero), height = roomForWord(hero.title.offsetTop);
	let best = null;
	for (let n = 1; n <= Math.min(3, words.length); n++) {
		const lines = balance(words, n), { size } = fit(lines, width, height);
		if (!best || size > best.size) best = { size, lines };
	}
	return best.lines;
}
