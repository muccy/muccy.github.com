// Where everything goes: title, room for the team, the object and its cubes. Runs again whenever the size, the language or the word changes.
import { $, CENTRED, calm, clamp, narrow, twoColumns } from "./util.js";
import { gl } from "./gpu.js";
import { balance, fit, typeset } from "./glyphs.js";
import { AROUND, COLOURS, HALF, LOW, TURNED, cellsOf, range } from "./things.js";
import { DISTANCE, EYE, TEAM, crewOf, hero, release, sections, team, world } from "./world.js";
import { moveObject } from "./acts.js";

/** Formations of fifteen: [x, level] of each worker, in workers; the lower levels come first. */
const levels = (n, row) => Array.from({ length: n }, (_, level) => row(level).map(x => [x, level])).flat();
const FORMATIONS = [
	/* pyramid */ levels(5, level => Array.from({ length: 5 - level }, (_, i) => i - (4 - level) / 2)),
	/* stairs */ levels(5, level => [0, 1, 2, 3, 4].slice(level).map(x => x - 2)),
	/* towers */ levels(5, () => [-1.6, 0, 1.6]),
	/* castle */ levels(5, level => [-2, -1, 0, 1, 2].filter((_, i) => level < [5, 2, 1, 2, 5][i])),
];
export const formationOf = s => FORMATIONS[s.formation % FORMATIONS.length];
/** Centre of a place in the formation, and how high its feet are. */
export const placeOf = (s, [x, level]) => ({ x: (s.stage.x0 + s.stage.x1) / 2 + x * s.unit * .90, y: -level * s.unit * .75 });

/** Beside the formation, looking at it. */
export const leadPlace = s => ({ x: Math.max((s.stage.x0 + s.stage.x1) / 2 - s.unit * 3.3, s.unit * .7), z: s.unit * 1.7 });

const NOTES = [50, 55, 47, 52, 45, 50, 55, 47, 50], SCALE = [0, 2, 4, 7, 9];
/** A title climbs a pentatonic scale from its section's own note, at most three octaves whatever its length. */
function pitch(s, i, n) {
	const step = Math.round(i * Math.min(1, 14 / Math.max(1, n - 1)));
	return NOTES[s.n % NOTES.length] + SCALE[step % 5] + 12 * Math.floor(step / 5);
}

const gutterOf = s => parseFloat(getComputedStyle(s.title).paddingRight);
/** Height the floor needs below the letters' feet for a team this big to walk on. */
const depth = unit => { const z = unit * 2.65; return EYE * z / (DISTANCE - z) + 10; };
/** How much of the height of its stage an object takes: the rest is air. */
const FILL = .93;
/** The widest objects would crowd the title they stand under: how much of that size they take there. */
const MODEST = { ds: .88 };

/** How far in front of the wall the nearest side of an object is, in workers: where the floor is free for the team. */
export const FRONT = .45;

/** The object stands under its title: everywhere on a narrow screen, and in the sections that have it in the middle. */
const under = s => !s.hero && (narrow() || s.staging === "middle");

/** Height left for a title and the object under it, so that they fit in the window with their text: at the end of the page as soon as it is centred, elsewhere on wide screens. */
function roomBelow(s) {
	if (s.staging !== "middle" || (s.id === "contact" ? innerWidth < CENTRED : narrow())) return Infinity;
	return Math.max(220, innerHeight - s.title.offsetTop - depth(teamUnit()) - 26 - $(".body", s.el).offsetHeight);
}
const teamUnit = () => clamp(innerHeight * .084, 42, 78);

/**
 * The stage is where the team works: on the right of the first page, beside a job's title on wide screens, under the title on narrow ones.
 * Beside a title of one line it is lower, or the title would stand under a large empty space. Returns the width left for the title.
 * side: of the title, 1 on its right, -1 on its left, 0 under it.
 */
function setStage(s, gutter, lines) {
	const small = narrow(), room = s.w - 2 * gutter, beside = !s.hero && !under(s), left = beside && s.staging === "left";
	const columns = s.hero && twoColumns(), width = columns ? room * .52 : beside ? room * .37 : s.hero && !small ? room * .8 : room;
	const height = s.hero ? (small ? Math.max(108, Math.min(innerHeight * .5 - 196, innerHeight * (innerWidth < CENTRED ? .24 : .30))) : innerHeight * .32) : under(s) ? Math.min(innerHeight * .31, roomBelow(s) * .56) : Math.min(innerHeight * (lines > 1 ? .45 : .38), width * 1.15, unitFor(s, width) * shapeOf(s).tall / FILL, lines > 1 ? Infinity : 380);
	const x1 = left ? gutter + width : beside || columns ? s.w - gutter : s.w / 2 + width / 2;
	s.stage = { height, beside, side: left ? -1 : beside ? 1 : 0, x0: x1 - width, x1 };
	if (!columns) s.unit = s.hero ? clamp(Math.min(height / 4.4, width / 5.4), 28, 132) : teamUnit();
	return left ? s.w - gutter - parseFloat(getComputedStyle(s.title).paddingLeft) : beside ? room * .60 : room;
}
/** ...and the width, where the team stands beside the title and not under it. */
const widthForWord = () => twoColumns() && hero.aside ? hero.aside - 16 - gutterOf(hero) : hero.w - 2 * gutterOf(hero);
/** Height left for the hero's word once the team and the text have theirs. */
function roomForWord(top) {
	const text = $(".low").offsetHeight;
	return twoColumns() ? clamp(innerHeight - top - text - 72, Math.min(120, innerHeight * .28), innerHeight * .40)
		: clamp(innerHeight - top - depth(hero.unit) - text - 24 - hero.stage.height, Math.max(110, innerHeight * (narrow() ? .215 : 0)), innerHeight * (narrow() ? .38 : .47));
}

/**
 * Lays out a section's title. The same text at another size keeps its letters, whatever they are doing.
 * typed: the visitor's word, which goes where the title has already made room. measure: only make room.
 */
function setTitle(s, lines, { typed = false, measure = false } = {}) {
	const gutter = gutterOf(s), whole = setStage(s, gutter, lines.length), width = typed ? widthForWord() : whole, { stage } = s, top = s.title.offsetTop;
	const { letters, bottom } = typeset(lines, width, s.hero ? roomForWord(top) : (under(s) ? Math.min(innerHeight * .30, roomBelow(s) * .44) : innerHeight * .42), parseFloat(getComputedStyle(s.title).paddingLeft), top, s.hero ? { tight: true } : { most: narrow() ? hero.size : Infinity });
	if (s.hero && !typed) s.size = letters[0].size;
	if (!typed && s.hero && twoColumns()) {
		s.title.style.height = bottom - top + 2 + "px";
		s.title.style.marginBottom = "";
		s.base = bottom;
		// the tallest formation is five workers high, arms up, and needs its floor
		const { clientHeight } = s.el, unitIn = (from, x0) => clamp(Math.min((clientHeight - from - 24) / 6, (stage.x1 - x0) / 7.2), 30, 112);
		// in a low window the title is short: the team stands beside it, if it is much bigger there than under it
		const end = Math.max(stage.x0, ...letters.map(l => l.X + l.hx + 16));
		s.aside = unitIn(top, end) > unitIn(bottom, stage.x0) * 1.15 ? end : 0;
		s.unit = s.aside ? unitIn(top, end) : unitIn(bottom, stage.x0);
		s.floor = clientHeight - depth(s.unit);
		s.end = clientHeight;
	} else if (!typed) {
		s.floor = (stage.beside ? Math.max(bottom, top + stage.height) : bottom + 14 + stage.height) + 2;
		s.title.style.height = s.floor - top + 2 + "px";
		s.title.style.marginBottom = depth(s.unit) + 10 + "px";
		s.end = s.floor + depth(s.unit) + 10;
		s.base = bottom;
	}
	if (s.hero && twoColumns() && s.aside) stage.x0 = s.aside;
	if (measure) return;
	s.sharp = false;
	// a word of the visitor's on fewer lines stands in the middle of the room the title has made
	const down = typed ? (s.base - bottom) / 2 : (stage.beside ? s.floor - 2 : s.base) - bottom;
	if (getComputedStyle(s.title).textAlign === "center") for (const row of lines.keys()) {
		const line = letters.filter(l => l.row === row), first = line[0], last = line[line.length - 1], across = (s.w - first.X + first.hx - first.pad - last.X - last.hx + last.pad) / 2;
		for (const l of line) l.X += across;
	}
	for (const l of letters) { l.Y += down; l.bottom += down; l.thick = l.size * .085; }
	s.titleLeft = Math.min(...letters.map(l => l.X - l.hx + l.pad));
	s.titleRight = Math.max(...letters.map(l => l.X + l.hx - l.pad));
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
		i, atlas: null, st: full ? "set" : "spec", x: l.X, y: l.Y, z: 0, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wz: 0,
		shear: 0, shearing: 0, squash: 0, squashing: 0, flash: 0, slot: full ? 0 : 1, air: s.hero, k: full, to: full, swelling: 0, rest: 0,
		midi: pitch(s, i, letters.length),
	}));
	s.wave = 0;
	crewOf(s).forEach(release);
}

/* ---------- the object ---------- */

/** The object idles on a slow turntable, so its solid sides show; over the heads of a whole line it has to turn less. */
export const turn = s => TURNED[s.id] + (calm ? 0 : (s.id === "contact" ? .07 : .16) * Math.sin(world.time * .45 + s.n));
/** How big the object is as it stands there turned, in cells. */
function shapeOf(s) {
	const cells = cellsOf(s.id), most = i => Math.max(...cells.map(cell => Math.abs(cell[i]))) + .5;
	const X = most(0), Z = most(2), high = Math.max(...cells.map(cell => cell[1])) + 1, c = Math.cos(TURNED[s.id]), n = Math.abs(Math.sin(TURNED[s.id]));
	const wide = 2 * (X * c + Z * n), deep = X * n + Z * c;
	// seen from above, what is deep is tall as well: a flat object that is very deep would leave no room for its leap
	return { wide, deep, high: high * (LOW[s.id] || 1), tall: under(s) ? high + deep * .8 : Math.max(high + deep * .52, (high + deep * 1.1) / 1.35) };
}
/** The biggest cell for an object this wide; on a big screen the object does not grow for ever. */
const unitFor = (s, width) => Math.min(width / shapeOf(s).wide, innerHeight * .05);
/** How many pieces an object is carried in, more or less, and the fewest cubes that are worth a trip. */
const PIECES = 8, FEWEST = 14;
/**
 * Cuts an object, from the floor up, into pieces that somebody can carry on the head: a part of a layer, or a few small layers together.
 * Within a layer the first piece is the one furthest from where they come in; what has a gap in the middle is two pieces.
 */
function intoPieces(cubes, side) {
	const most = Math.max(FEWEST, Math.ceil(cubes.length / PIECES));
	let piece = -1, room = 0;
	for (const level of new Set(cubes.map(b => b.level))) {
		const layer = cubes.filter(b => b.level === level).sort((a, b) => (a.X - b.X) * (side || 1)), parts = [];
		for (const [i, b] of layer.entries()) {
			if (!i || Math.abs(b.cell[0] - layer[i - 1].cell[0]) > 1) parts.push([]);
			parts.at(-1).push(b);
		}
		if (parts.length === 1 && layer.length <= room) { room -= layer.length; for (const b of layer) b.piece = piece; continue; }
		for (const part of parts) {
			const n = Math.ceil(part.length / most);
			for (const [i, b] of part.entries()) b.piece = piece + 1 + Math.floor(i * n / part.length);
			piece += n;
		}
		room = parts.length === 1 ? most - layer.length : 0;
	}
}
/** Gives every cube of the section's object its place, bottom row first. */
function setThing(s) {
	const { stage } = s, cells = cellsOf(s.id), was = s.cubes, { wide, deep, high, tall } = shapeOf(s), width = stage.x1 - stage.x0;
	const unit = Math.min(unitFor(s, width), stage.height * FILL / tall) * (under(s) && MODEST[s.id] || 1);
	const middle = (stage.x0 + stage.x1) / 2;
	stage.cx = clamp(middle + stage.side * wide * unit * .1, stage.x0 + wide * unit / 2, stage.x1 - wide * unit / 2);
	stage.radius = deep * unit;
	stage.half = wide * unit / 2;
	stage.high = high * unit;
	stage.z = s.unit * FRONT - stage.radius;
	// the match is played clear of the strip of the buttons (site.css), on both sides alike
	stage.pitch = Math.min(width / 2, s.w / 2 - 60 - s.unit * .55);
	// a cube is a little smaller than its cell; its size is half its side, as for everything that is drawn
	s.cell = unit;
	s.cube = unit * .485;
	const full = new Set(cells.map(cell => cell.slice(0, 3).join())), taken = (...cell) => full.has(cell.join());
	const placed = ([x, y, z, colour]) => ({ cell: [x, y, z, colour], X: x * unit, Y: -unit * (y + .5), Z: z * unit, tint: COLOURS.indexOf(colour), live: null });
	s.cubes = cells.filter(cell => !cell[4]).map(([x, y, z, colour]) => ({
		...placed([x, y, z, colour]), st: "spec", by: null, level: y,
		x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wz: 0, flash: 0, rest: 0,
		/** which of the pieces that are carried in it belongs to, and where it is in what somebody carries, from the middle of the bottom */
		piece: 0, hold: [0, 0, 0],
		/** only the cubes nearest to the reader are in the drawing */
		inPlan: !range(z + 1, HALF).some(front => taken(x, y, front)),
	})).sort((a, b) => a.level - b.level || a.Z - b.Z);
	intoPieces(s.cubes, stage.side);
	if (was.length) {
		for (const [i, b] of was.entries()) { const { X, Y, Z } = s.cubes[i]; Object.assign(b, { X, Y, Z }); }
		s.cubes = was;
	} else if (calm) for (const b of s.cubes) b.st = "set";
	const at = new Map(s.cubes.map(b => [b.cell.slice(0, 3).join(), b]));
	s.stuffing = cells.filter(cell => cell[4]).map(cell => {
		const next = AROUND.map(side => at.get(side.map((v, i) => v + cell[i]).join())).filter(Boolean);
		// what is deep inside has only its like around it: it waits for the whole layer
		return { ...placed(cell), next: next.length ? next : s.cubes.filter(b => b.level === cell[1]) };
	});
	moveObject(s, 0, turn(s));
}

/* ---------- the whole page ---------- */

const textOf = id => $(".low, .body", document.getElementById(id));
/** What is being read: the section across the middle of the window, or a little above, and how far down the window its text begins. */
export function reading() {
	const { id } = sections.filter(({ el }) => el.getBoundingClientRect().top < innerHeight * .4).pop() || hero;
	return { id, top: textOf(id).getBoundingClientRect().top };
}
export function readAgain({ id, top }) { scrollBy({ top: textOf(id).getBoundingClientRect().top - top, behavior: "instant" }); }
/** Runs something that changes how high the page is, and leaves whoever is reading at the same words. */
export function inPlace(change) {
	const place = reading();
	change();
	if (scrollY > 0) readAgain(place);
}

/** After a change of size, whoever stands in the formation is moved to where that place is now. */
function regroup() {
	const formation = formationOf(hero);
	for (const m of crewOf(hero)) if (m.st === "on") {
		const { x, y } = placeOf(hero, formation[m.spot]);
		Object.assign(m, { x, z: hero.unit, y, ground: y, climbing: null });
	}
}
/** With reduced motion the team stands already in place; whoever is at another section stays there. */
function pose() {
	hero.formation = 0;
	if (team[TEAM].sec === hero) Object.assign(team[TEAM], { ...leadPlace(hero), arms: 0, smile: 1, yaw: .5 });
	for (const m of team.slice(0, TEAM)) if (m.sec === hero) {
		const place = FORMATIONS[0][m.i], { x, y } = placeOf(hero, place);
		Object.assign(m, { st: "on", spot: m.i, level: place[1], x, y, ground: y, z: hero.unit, apart: place[1] ? 1 : 0, smile: 1, yaw: 0 });
	}
}
/** The line that dates a look stands on its title, and is written on a line of the notepad (shaders.js). */
function placeCaption(s) {
	const ink = Math.min(...s.letters.map(l => l.Y - l.hy + l.pad));
	s.caption.style.left = getComputedStyle(s.title).paddingLeft;
	// a new look has reached the line once it is behind most of it
	s.dated = s.caption.offsetLeft + parseFloat(getComputedStyle(s.caption).fontSize) * 10;
	const high = s.caption.offsetHeight, top = Math.max(12, ink - high - s.letters[0].size * .10 - 6);
	s.caption.style.top = top + "px";
	s.ruled = top + high / 2 + parseFloat(getComputedStyle(s.caption).fontSize) * .6;
}
/** What a title says and how it breaks, from the page. */
function linesOf(s) {
	const { dataset } = s.title, other = innerWidth < CENTRED ? dataset.narrow : !narrow() && dataset.wide;
	return other ? other.split("|") : [...s.title.children].map(line => line.textContent.trim());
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
	s.caption.textContent = "\u00a0";
	s.el.append(s.caption);
}

export function layout() {
	for (const s of sections) {
		s.title.style.height = "";
		s.w = s.el.clientWidth;
		setTitle(s, linesOf(s), { measure: s.hero && world.word !== null });
		if (!s.hero) setThing(s);
		if (!s.canvas) canvasFor(s);
		placeCaption(s);
	}
	regroup();
	for (const s of sections) s.height = s.el.clientHeight;
	if (world.word !== null) setWord(world.word);
	else if (calm) pose();
}

/** Asks the team for another word, over one to four lines, whichever makes it biggest; null gives the title back. */
export function setWord(text) {
	world.word = text;
	setTitle(hero, text === null ? linesOf(hero) : breakWord(text), { typed: text !== null });
	if (calm) pose();
}
/** Over how many lines the visitor's word covers the most. */
function breakWord(text) {
	const words = text.split(" "), width = widthForWord(), height = roomForWord(hero.title.offsetTop);
	let best = null;
	for (let n = 1; n <= Math.min(4, words.length); n++) {
		const lines = balance(words, n), { ink } = fit(lines, width, height, { tight: true });
		if (!best || ink > best.ink * 1.04) best = { ink, lines };
	}
	return best.lines;
}
