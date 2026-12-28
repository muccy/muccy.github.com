// What the fifteen do. A worker is always in one state ("st"); each job below moves it on and says where to go: [x or null, z, haste].
import { CENTRED, calm, clamp, ease, mix, narrow, random, toward, wide } from "./util.js";
import { noise } from "./sound.js";
import { TEAM, crewOf, hand, inRoom, near, release, team, world } from "./world.js";
import { FRONT, formationOf, leadPlace, placeOf } from "./stage.js";
import { SWING, WING, seat } from "./acts.js";

const stay = m => [null, m.z, 1];
/** The way out: always on the side of the object when that stands beside the title, so nobody carries cubes across the letters. */
const exit = (s, m, far) => (s.hero ? 1 : s.stage.side || m.x - s.w * .5) > 0 ? s.w + far : -far;

/* ---------- letters: the team never leaves one out of its word ---------- */

const waiting = l => !l.by && (l.st === "spec" || l.st === "fall" && l.rest > .35);
/** The rows of places where letters are blown up: how far each is moved aside, as a share of a place, and how near the reader. */
const ROWS = [[.12, .5], [.36, 1.35], [.24, 2.2]];
/** Where letters are blown up: as many places on the stage as there is room for, and the text stays clear. */
function* workshops(s) {
	const { x0, x1 } = s.stage, S = s.unit, widest = Math.max(...s.letters.map(l => l.hx)) * 2 * ROOM;
	const n = clamp(Math.floor((x1 - x0) / (S * .8 + widest)), 2, 6), wide = (x1 - x0) / n;
	for (let i = 0; i < ROWS.length * n; i++) { const [aside, near] = ROWS[Math.floor(i / n)]; yield { id: i, x: x0 + wide * (i % n + aside), z: S * near }; }
}
/** A free worker takes a letter that is missing: the first one to blow up, or the nearest one that lies about. */
function claim(m, s) {
	if (m.st !== "free" || m.wait >= 0) return false;
	const missing = s.letters.filter(l => waiting(l) && l.atlas && !team.some(o => o.seat === l));
	if (!missing.length) return false;
	const [first] = missing, letter = first.air ? first : missing.reduce((a, b) => Math.abs(b.x - m.x) < Math.abs(a.x - m.x) ? b : a);
	if (letter.air) {
		const used = new Set(s.letters.filter(l => l.by && l.air).map(l => l.shop.id)), shop = [...workshops(s)].find(({ id }) => !used.has(id));
		if (!shop) return false;
		letter.shop = shop;
	}
	letter.by = m;
	m.job = letter;
	m.st = letter.air ? "walk" : "reach";
	return true;
}
/** When everybody is standing in the formation, the topmost one jumps down for a missing letter. */
export function summon(s) {
	if (!s.hero || !s.letters.some(waiting)) return;
	const crew = crewOf(s);
	if (crew.some(m => m.st === "free")) return;
	const top = crew.filter(m => m.st === "on").sort((a, b) => b.level - a.level)[0];
	if (top) release(top);
}

/** How much faster than at a walk somebody goes to fetch, and with a load on the head. */
const FETCHING = 2.8, HAULING = 2.4;
const BREATH = .24, INHALE = .42;
/** How many breaths a letter takes. */
const BREATHS = 2;
/** How big a letter gets on the floor; it finishes growing on its way up, so a whole word never crowds the stage. */
const ROOM = .62;
/** walk → blow (a few breaths: the worker swells, then the letter does) → free. The letter then floats up into the word. */
function blowUp(m, s, S, dt) {
	const l = m.job;
	if (m.st === "walk") {
		const { x, z } = l.shop;
		if (Math.abs(m.x - x) > 8 || Math.abs(m.z - z) > 10) return [x, z, FETCHING];
		m.st = "blow";
		m.t = 0;
		Object.assign(l, { st: "grow", k: .03, to: .05, swelling: 0, rx: 0, ry: 0, rz: 0, by: m, age: 0 });
	}
	const before = m.t % 1;
	m.t += dt / BREATH;
	const breath = Math.floor(m.t), now = m.t - breath, out = clamp((now - INHALE) / (1 - INHALE), 0, 1);
	if (m.t >= BREATHS) {
		Object.assign(l, { st: "rise", t: 0, start: [l.x, l.y, l.z], by: null, to: 1, duration: .42 + Math.max(0, l.y - l.Y) / 2400 });
		Object.assign(m, { job: null, st: "free", wait: .05, puff: 0, blow: 0, vy: -S * 3.4 });
	} else {
		m.puff = now < INHALE ? ease(now / INHALE) : 1 - ease(out);
		m.blow = now < INHALE ? .35 : 1;
		l.to = Math.max(l.to, ROOM * (breath + ease(out)) / BREATHS);
		if (before < INHALE && now >= INHALE) { m.squashing -= 2.4; noise("puff", m.x, breath); }
	}
	return stay(m);
}
/** reach → lift → carry → toss → free. */
function putBack(m, s, S) {
	const l = m.job;
	if (m.st === "reach") {
		if (Math.abs(m.x - l.x) >= 14) return [l.x, clamp(l.z + 10, 20, S * 1.5), 1.4];
		Object.assign(l, { st: "carried", start: [l.y, l.rx, l.rz] });
		m.st = "lift";
		m.wait = .26;
		m.squashing -= 3;
	}
	if (m.st === "lift") {
		const e = ease(1 - Math.max(0, m.wait) / .26);
		l.y = mix(l.start[0], s.floor - S - l.hy + l.pad, e);
		l.rx = mix(l.start[1], 0, e);
		l.rz = mix(l.start[2], 0, e);
		l.x = mix(l.x, m.x, e);
		l.z = mix(l.z, m.z, e);
		if (m.wait < 0) m.st = "carry";
	}
	if (m.st === "carry") {
		if (Math.abs(m.x - l.X) >= 8) return [l.X, S * .7, 1];
		m.st = "toss";
		m.wait = .13;
		m.squashing -= 6;
	}
	if (m.st === "toss" && m.wait < 0) {
		Object.assign(l, { st: "fly", t: 0, start: [l.x, l.y, l.z, l.rz], by: null, duration: .42 + Math.min(.22, Math.abs(l.y - l.Y) / 2600) });
		Object.assign(m, { job: null, st: "free", wait: random(.05, .2), vy: -S * 2.6 });
		m.squashing += 9;
	}
	return stay(m);
}
/** A letter on the head follows it, and leans with the run. */
function hoist(m, s, S, lean, dt) {
	const l = m.job;
	l.x = m.x;
	l.z = m.z;
	l.y = s.floor + m.y - S * (1 + m.squash) - l.hy + l.pad - Math.abs(Math.sin(m.stride)) * S * .05 * m.run;
	l.rz += (clamp(lean * .09, -.1, .1) - l.rz) * toward(8, dt);
}

/* ---------- a job's object ---------- */

const ready = (b, st) => b.st === st && !b.by && (st === "spec" || b.rest > .22);
/** As many build as can come and go without getting in each other's way (fewer where they are big beside the object), the lead among them. */
const builds = m => m.lead || m.i < (innerWidth < CENTRED ? 7 : 10);
/** The most cubes of a pile picked up from the floor. */
const PILE = 16;
/** An armful for one trip: a pile of loose ones that lie near each other first, then the next piece of the object. */
function armful(s, m) {
	const loose = s.cubes.filter(b => ready(b, "fall"));
	let cubes;
	if (loose.length) {
		const one = loose.reduce((a, b) => Math.abs(b.x - m.x) < Math.abs(a.x - m.x) ? b : a);
		cubes = loose.filter(b => Math.abs(b.x - one.x) < s.unit * 2.2).sort((a, b) => Math.abs(a.X - one.X) - Math.abs(b.X - one.X)).slice(0, PILE);
	} else {
		const missing = s.cubes.filter(b => ready(b, "spec"));
		if (!missing.length) return null;
		const next = Math.min(...missing.map(b => b.piece));
		cubes = missing.filter(b => b.piece === next);
	}
	for (const b of cubes) b.by = m;
	return { cubes, loose: loose.length > 0 };
}
/** Everybody has a lane, so two loads that cross pass one behind the other; whoever brings cubes stays in front of the object (stage.z). */
const lane = (m, S, from = FRONT + .1) => S * (from + m.i * 7 % TEAM / TEAM * (1.2 - from));
/**
 * Who stays once a section is built, and where, as shares of the title's width: on its letters, or standing in front of it.
 * Everybody standing looks at the next one's place, or at the object. Whoever has no part here goes: a crowd with nothing to do
 * would only be in the way of reading.
 * front: before the object, with the back to the reader, as shares of half its width.
 * pitch: where the stage is as wide as the page, how far from its middle, as shares of half the pitch (stage.js); the lead is beside the object.
 * row: the whole team stands in one line, as at the end of a play, and looks at the reader.
 * phone: who is there where the object is under its title. at: how far from its side, in workers, negative on the left; next: whom this one
 * stands beside, further from the object; watch: whom it looks at, when that is not the object.
 */
const LEAD = -1, LEFT = { who: LEAD, at: -.55, z: 1.35 };
const PAIR = [LEFT, { who: 0, at: .5, z: 1.7, next: 2, watch: 2 }, { who: 1, at: 1.5, z: 1.45, watch: 1 }];
const SCENES = {
	imagonist: { sit: [.46, .97], stand: [.14, .26], phone: PAIR },
	tannico: { sit: [.52], stand: [.80, .92], phone: [{ who: 0, at: -.55, z: 1.5 }, { who: LEAD, at: 1, z: 1.5 }] },
	// an audience for the television
	fascino: { sit: [.62, .98], stand: [], front: [-.1, .62], phone: [LEFT, { who: 0, front: -.12 }, { who: 1, front: .62 }] },
	// two sides, and the lead for referee
	tmw: { pitch: [-WING, WING, -.79, .79, -.97, .97], phone: [{ who: LEAD, at: -.55, z: .8 }, { who: 0, at: .7, z: 1.5 }] },
	blogo: { sit: [.60, .97], stand: [.42, .54], phone: PAIR },
	// a job done alone
	spk: { sit: [], stand: [], phone: [LEFT], alone: true },
	ds: { sit: [1], stand: [.30], phone: [{ who: LEAD, at: .5, z: 1.5 }] },
	// (never on the last letter: in Italian it is an "e", and the boots would be its accent)
	good: { sit: [.04, .60], stand: [.70, .82], phone: [LEFT, { who: 0, at: .95, z: 1.6 }] },
	background: { sit: [.38, .52], stand: [], phone: [{ who: 0, at: -.5, z: 1.5 }, { who: LEAD, at: .6, z: 1.4 }] },
	contact: { sit: [], stand: [], phone: [], row: true },
};
/** The letters whose tail reaches below the last line. */
const tailsOf = s => s.letters.filter(l => l.row === s.letters[s.letters.length - 1].row && /[gjpqyQ,]/.test(l.char));
/** The nearest x in front of the title where nobody covers the tail of a letter. */
function clearOf(s, x) {
	const reach = s.unit * .75, tails = tailsOf(s);
	for (const l of tails) if (Math.abs(x - l.X) < l.hx + reach * .6) x = l.X + (x < l.X ? -1 : 1) * (l.hx + reach * .6);
	return x;
}
/** Letters without a top to sit on. */
const SHARP = /[uvwxyUVWXYJLA.,'’!?-]/;
/** Where a letter with a tall stem on one side can be sat on, from its centre. */
const stemOf = l => (/[bhk]/.test(l.char) ? -1 : l.char === "d" ? 1 : 0) * (l.hx - l.pad) * .55;
/** The letters of a title with nothing but air above them, from the left. */
const skyline = s => s.letters.filter(l => !s.letters.some(o => o.row < l.row && Math.abs(o.X - l.X) < o.hx + l.hx - o.pad - l.pad)).sort((a, b) => a.X - b.X);
/** In front of the object, looking at it. */
const before = (s, share) => ({ x: s.stage.cx + s.stage.half * share, z: s.unit * 2.05, away: true });
/** The place in the line: the lead in the middle, as many of the others on its sides as there is room for (who stands nearer looks wider apart). */
function inRow(s, slot, lead) {
	const { stage } = s, S = s.unit, left = Math.min(s.titleLeft, stage.x0), room = Math.max(stage.x1, s.titleRight) - left;
	const share = wide() ? .85 : .95; // clear of the buttons
	const most = Math.floor(room * share / (S * .87)), n = most > TEAM ? TEAM + 1 : most - 1 | 1, middle = n >> 1, i = lead ? middle : slot < middle ? slot : slot + 1;
	return i < n ? { x: left + room / 2 + (i - (n - 1) / 2) * Math.min(room * share / n, S * 1.12), z: S * 2.4, row: true } : null;
}
/** Around the object, under its title. */
function aroundObject(s, me) {
	const { stage } = s, S = s.unit, places = SCENES[s.id].phone, mine = places.find(({ who }) => who === me);
	const xOf = ({ at, next }) => {
		const x = clamp(stage.cx + Math.sign(at) * (stage.half + S * Math.abs(at)), S * .68, s.w - S * .68);
		if (!next) return x;
		return at < 0 ? Math.max(x, xOf(places[next]) + S * 1.07) : Math.min(x, xOf(places[next]) - S * 1.07);
	};
	if (!mine) return null;
	if (mine.front) return before(s, mine.front);
	return { x: xOf(mine), z: S * mine.z, watch: mine.watch ? xOf(places[mine.watch]) : stage.cx };
}
/** On its side of the pitch, looking at the ball. */
function onPitch(s, slot, lead) {
	const { stage } = s, S = s.unit, share = SCENES[s.id].pitch[slot];
	if (lead) return { x: stage.cx + stage.half + S * .5, z: S * .8, watch: stage.cx };
	return share ? { x: stage.cx + stage.pitch * share, z: S * (slot < 2 ? .75 : slot < 4 ? 1.7 : 1.2), watch: stage.cx } : null;
}
/** This worker's place at rest, and what is worth looking at from there; null is off the stage. */
function markOf(s, { i, lead }) {
	const { stage } = s, S = s.unit, slot = (i + s.n * 4) % TEAM, { sit = [], stand = [], front = [], row, pitch, alone } = SCENES[s.id];
	if (row) return inRow(s, slot, lead);
	if (narrow()) return aroundObject(s, lead ? LEAD : slot);
	if (pitch) return onPitch(s, slot, lead);
	const { side } = stage, post = clamp(stage.cx - side * (stage.half + S * .55), S * .7, s.w - S * .7);
	// never in front of the nearest letter
	if (lead) return { x: side < 0 ? Math.min(post, s.titleLeft - S * .45) : Math.max(post, s.titleRight + S * .45), z: S * 1.35, watch: stage.cx };
	if (alone) return null;
	const at = share => s.titleLeft + (s.titleRight - s.titleLeft) * share, n = slot - sit.length, last = n - stand.length;
	if (last >= 0) return last < front.length ? before(s, front[last]) : null;
	const inFront = side < 0 ? Math.max : Math.min;
	// without tails the letters end lower, and the helmets have to stay clear of them
	const nearer = tailsOf(s).length ? 0 : .55;
	// (in a low window the buttons at the edge are as high as the scene)
	const edge = s.w - (innerHeight > 520 ? 0 : 60);
	if (n >= 0) return { x: clamp(inFront(clearOf(s, at(stand[n])), post - side * S * (.2 + 1.1 * (stand.length - n))), S * (.7 + n), edge - S * (stand.length - n - .3)), z: S * ((n % 2 ? 1.45 : 1.7) + nearer), watch: stand.length > 1 ? at(stand[1 - n]) : stage.cx };
	const upper = skyline(s), wanted = Math.round((upper.length - 1) * sit[slot]);
	const flat = upper.filter(l => !SHARP.test(l.char)), far = l => Math.abs(upper.indexOf(l) - wanted);
	if (!flat.length) return null;
	const letter = flat.reduce((a, b) => far(b) < far(a) ? b : a);
	// it goes there in front of the letters: behind them only bits of it would be seen
	return { x: letter.X + stemOf(letter), z: S * 1.6, letter, watch: stage.cx };
}
/** What is said to be a job done alone is not cheered by those who have lent a hand: they go. */
const cheers = ({ lead, sec }) => lead || !SCENES[sec.id]?.alone;
/** Whoever is there when it is done lines up in front of it, the lead first and as many as fit side by side; the others keep out. In front of the page they look farther from its middle than they are, the more the wider it is: hence the margin. */
export function lineUp(s) {
	const S = s.unit, gap = S * 1.15, from = S * .6 + s.w * .045, room = s.w - from * 2, { cx } = s.stage, far = m => m.lead ? 0 : Math.abs(m.x - cx);
	const crowd = crewOf(s).filter(m => cheers(m) && !m.seat && m.x > -S && m.x < s.w + S).sort((a, b) => far(a) - far(b)).slice(0, Math.floor(room / gap) + 1).sort((a, b) => a.x - b.x);
	const span = (crowd.length - 1) * gap, left = clamp(cx - span / 2, from, from + room - span);
	for (const m of team) m.cheer = null;
	crowd.forEach((m, i) => { m.cheer = { x: left + i * gap, z: S * (i % 2 ? 2.1 : 1.8) }; });
}
const topOf = l => l.Y - l.hy + l.pad;
/** free → climb (onto a letter) → sit, or just a walk to one's own mark. */
function rest(m, s, S, dt) {
	if (m.st === "free" && s.party > 0 && cheers(m)) {
		if (!m.cheer) return [exit(s, m, 90), m.z, HAULING];
		if (m.y >= 0 && m.wait < 0 && Math.random() < dt * 7) m.vy = -S * random(3, 5);
		return [m.cheer.x, m.cheer.z, HAULING];
	}
	m.mark ??= markOf(s, m) || { off: true };
	const { mark } = m, { letter } = mark;
	if (mark.off) return [exit(s, m, 90), m.z, 1.1];
	if (letter && letter.st !== "set") {
		// the seat has gone: a leap in the air, down to the floor, and whoever sat there sees to it and climbs up again
		if (m.st !== "free") { const { y } = m; release(m); Object.assign(m, { y, mark, vy: -S * 3.6, wait: -.01 }); claim(m, s); }
		return stay(m);
	}
	if (m.st === "free") {
		if (!letter || Math.abs(m.x - mark.x) > 6 || Math.abs(m.z - mark.z) > 8) return [mark.x, mark.z, .85];
		Object.assign(m, { st: "climb", t: 0, start: [m.y, m.z], seat: letter });
		m.squashing -= 4;
		noise("hop", m.x, 2);
	}
	const high = topOf(letter) - s.floor + S * .05;
	if (m.st === "sit") m.ground = high;
	if (m.st === "climb") {
		m.t += calm ? 1 : dt / .55;
		const t = Math.min(1, m.t);
		m.climbing = mix(m.start[0], high, t) - Math.sin(Math.PI * t) * S * .9;
		m.z = mix(m.start[1], letter.thick * .5, t ** 3);
		if (t >= 1) { Object.assign(m, { st: "sit", climbing: null, ground: high, y: high }); m.squashing -= 4; }
	}
	return stay(m);
}
/** Where the i-th cube of a load goes, from the middle of its bottom: a neat stack, two deep and as wide as who carries it, so that the face under it is seen. */
function stacked(s, i) {
	const { matrix } = s.pose, side = s.cube * 2.04, n = clamp(Math.floor(s.unit * 1.2 / side), 2, 4), x = (i % n - (n - 1) / 2) * side, z = (Math.floor(i / n) % 2 - .5) * -side;
	return [matrix[0][0] * x + matrix[2][0] * z, Math.floor(i / n / 2) * side, matrix[0][2] * x + matrix[2][2] * z];
}
/** One more cube on the head. */
function takeUp(s, m, b, from = [m.x, s.floor - s.unit * 1.2, m.z]) {
	Object.assign(b, { st: "carried", hold: stacked(s, m.has.length), x: from[0], y: from[1], z: from[2] });
	m.has.push(b);
}
/** Where one has to stand to put this in its place, as an x. */
const below = (s, cubes) => clamp(cubes.reduce((sum, b) => sum + seat(s, b)[0], 0) / cubes.length, s.unit * .6, s.w - s.unit * .6);
/** Somebody is still bringing what goes under this piece. (A pile fills holes, and waits for nobody: so nobody waits for ever.) */
function early(s, m) {
	const [{ piece, level }] = m.has;
	return m.has.every(b => b.piece === piece) && s.cubes.some(b => b.by && b.by !== m && b.st !== "place" && b.piece < piece && b.level < level);
}
/** How high above its feet somebody can put something, in workers: over the head, and a little throw. */
const REACH = 1.6;
/** How long the leap takes that brings something this high up. */
const leapFor = high => .24 + high / 2400;
/** From one who comes in with a piece to the next, in workers: so that they never come in a bunch. */
const SPACED = .95;
/** free → (load | gather) → haul → place (one leap, and it is put where it belongs) → free. */
function build(m, s, S, dt) {
	if (m.seat) {
		if (!s.cubes.some(b => ready(b, "fall") || ready(b, "spec"))) return rest(m, s, S, dt);
		release(m);
	}
	if (m.st === "free") {
		if (m.wait >= 0) return stay(m);
		const found = builds(m) ? armful(s, m) : null;
		if (!found) return rest(m, s, S, dt);
		m.mark = null;
		m.take = found.cubes;
		m.st = found.loose ? "gather" : "load";
	}
	if (m.st === "load") {
		// out between the object and those at work, and far enough for nobody to be seen waiting
		if (m.x >= -S * .85 && m.x <= s.w + S * .85) return [exit(s, m, S), S * (FRONT + .03), FETCHING];
		if (crewOf(s).some(o => o !== m && o.st === "haul" && Math.abs(o.x - m.x) < S * SPACED)) return stay(m);
		for (const b of m.take) takeUp(s, m, Object.assign(b, { rx: 0, rz: 0 }));
		m.take = [];
		m.st = "haul";
	}
	if (m.st === "gather") {
		const b = m.take[0];
		if (!b) m.st = "haul";
		else {
			if (Math.abs(m.x - b.x) < 16 && m.wait < 0) {
				// everything within reach at once
				const reached = m.take.filter(o => Math.abs(o.x - m.x) < S * .7);
				for (const o of reached) takeUp(s, m, o, [o.x, o.y, o.z]);
				m.take = m.take.filter(o => !reached.includes(o));
				m.wait = .05;
				m.squashing -= 2;
			}
			return [b.x, Math.abs(m.x - b.x) > S * .7 ? lane(m, S, .15) : Math.max(S * .15, b.z - s.cube - S * .24), HAULING];
		}
	}
	if (m.st === "haul") {
		const x = below(s, m.has), wait = early(s, m) && clamp(x + (Math.sign(m.x - x) || 1) * S * 1.5, S * .6, s.w - S * .6);
		if (wait) return [wait, lane(m, S), HAULING];
		if (Math.abs(m.x - x) >= 10 || m.wait >= 0) return [x, lane(m, S), HAULING];
		// its feet leave the floor by as much as its hands do not reach
		const high = Math.max(0, s.floor - Math.max(...m.has.map(b => seat(s, b)[1])) - S * REACH) + S * .3;
		Object.assign(m, { st: "place", t: 0, start: [m.y, high] });
		m.squashing -= 5;
		for (const b of m.has) Object.assign(b, { st: "place", hold: [b.x - m.x, b.y - s.floor - m.y, b.z - m.z] });
	}
	if (m.st === "place") {
		const [from, high] = m.start;
		m.t = Math.min(1, m.t + dt / leapFor(high));
		m.climbing = mix(from, -high, 1 - (1 - m.t) ** 2);
		if (m.t === 1) {
			noise("set", m.x);
			for (const b of m.has) Object.assign(b, { st: "set", by: null, rx: 0, rz: 0, flash: .9 });
			Object.assign(m, { st: "free", has: [], y: m.climbing, vy: 0, climbing: null, wait: 0 });
		}
	}
	return stay(m);
}

/** The page has another size: whoever sits stays on its letter, everybody else looks for a new place. */
export function resettle() {
	world.restless = true;
	// whoever was putting something in its place goes on where that place is now
	for (const m of team) if (m.st === "place") { m.x = below(m.sec, m.has); m.z = lane(m, m.sec.unit); }
	for (const m of team) if (m.mark) {
		const { stage } = m.sec;
		if (!m.seat) m.mark = null;
		else if (stage.beside) { m.x = m.mark.x = m.seat.X + stemOf(m.seat); m.mark.watch = stage.cx; }
		else release(m);
	}
}

/* ---------- the hero's formation: the fifteen are the construction ---------- */

/** free → run (to the foot of my place) → climb (one leap) → on; tumbling sends everyone back to free. */
function perform(m, s, S, dt) {
	const formation = formationOf(s), crew = crewOf(s);
	if (m.lead) { const { x, z } = leadPlace(s); return [x, z, 1]; }
	if (m.st === "tumble") {
		m.ground = 0;
		m.x = inRoom(s, m.x + m.tumbling * dt, S * .6);
		if (m.wait < 0 && m.y >= 0) m.st = "free";
		return stay(m);
	}
	if (m.st === "free") {
		m.ground = 0;
		if (m.wait >= 0 || s.pause > 0) return stay(m);
		// the lowest place that is free and has somebody under it
		const taken = new Set(crew.map(o => o.spot)), standing = new Set(crew.filter(o => o.st === "on").map(o => o.spot));
		const spot = formation.findIndex((place, i) => !taken.has(i) && !formation.some((other, j) => other[1] < place[1] - .5 && !standing.has(j)));
		if (spot < 0) return [s.w - S * .8, S * 2.1, 1];
		m.spot = spot;
		m.st = "run";
	}
	const level = m.level = formation[m.spot][1], place = placeOf(s, formation[m.spot]);
	if (m.st === "run") {
		if (Math.abs(m.x - place.x) > 6 || level && Math.abs(m.z - S * 1.75) > 8) return [place.x, level ? S * 1.75 : S, 2.1];
		Object.assign(m, { st: "climb", t: 0, start: [m.y, m.z] });
		m.squashing -= 4;
		noise("hop", m.x, level);
	}
	if (m.st === "climb") {
		m.t += dt / (.2 + level * .07);
		const t = Math.min(1, m.t);
		m.ground = 0;
		m.climbing = mix(m.start[0], place.y, t) - Math.sin(Math.PI * t) * S * (.35 + level * .12);
		m.z = mix(m.start[1], S, t);
		m.x += (place.x - m.x) * toward(21, dt);
		if (t >= 1) {
			Object.assign(m, { st: "on", climbing: null, ground: place.y, y: place.y });
			m.squashing -= 5;
			for (const o of crew) if (o.st === "on" && o.level < level && Math.abs(o.x - place.x) < S * .8) o.squashing -= 2.4;
		}
	}
	return stay(m);
}
/** Sends the formation tumbling; it comes back as a different one, as it does for a new word. */
export function topple(s, x) {
	noise("crash", x);
	s.pause = 1.1;
	s.formation++;
	const S = s.unit;
	for (const m of crewOf(s)) if (!m.lead) Object.assign(m, {
		st: "tumble", spot: null, climbing: null, ground: 0, wait: .7,
		tumbling: (m.x - x) * 1.6 + random(-130, 130), vy: -S * random(2, 7), z: S * random(1.1, 2.3),
	});
}

/* ---------- one worker, one instant ---------- */

/** Now and then a wave of arms runs along the line: seconds from one to the next, and how long it takes to cross. */
const WAVE = { every: 8, lasts: 1.7 };
function waving(m) {
	if (calm || !m.mark?.row || m.st !== "free") return false;
	const front = (world.time % WAVE.every) / WAVE.lasts * (m.sec.w + m.sec.unit * 2) - m.sec.unit;
	return Math.abs(m.x - front) < m.sec.unit * 1.1;
}
/** How long everybody cheers once something is built, in seconds. */
export const PARTY = 1.3;
/** Nobody raises the arms at the same moment as the next one, nor lowers them. */
const cheering = ({ i, cheer, sec: { party } }) => cheer && party > i * 3 % 5 * .1 && party < PARTY - i * 5 % 7 * .06;
const armsUp = (m, S) => m.has.length || waving(m) || ["carry", "toss", "lift", "climb", "tumble", "place"].includes(m.st) || m.y < m.ground - S * .12 || m.st === "on" && m.level >= 4 || m.st === "free" && cheering(m);

/** Out of a section that is no longer read, and into the one that is. */
function leave(m, s) {
	if (m.st !== "leave") { release(m); m.st = "leave"; m.wait = s.visible ? .5 : 0; }
	const x = exit(s, m, 90);
	if (m.x < -60 || m.x > s.w + 60 || m.wait < 0) {
		const { active } = world;
		const right = active.hero || (active.stage.side || m.i % 2) > 0, queue = 70 + m.i * clamp(active.w * .02, 12, 30);
		Object.assign(m, { sec: active, z: near(active, m), x: right ? active.w + queue : -queue, st: "free", wait: m.i * .03 });
	}
	return [x, m.z, FETCHING];
}
/** The letters come first, then the section's own work. */
function work(m, s, S, dt) {
	if (m.job || claim(m, s)) return m.job.air ? blowUp(m, s, S, dt) : putBack(m, s, S);
	// whoever finds no room to blow waits outside
	if (s.hero && s.letters.some(waiting)) return m.st === "free" && s.pause <= 0 ? [s.w + 80 + m.i * 14, S * 1.5, 1.2] : perform(m, s, S, dt);
	return s.hero ? perform(m, s, S, dt) : build(m, s, S, dt);
}

const idle = m => ["free", "on", "sit"].includes(m.st);
/** What an idle worker looks at, as an x: what the mark is there for, or the reader's hand; it changes its mind now and then. */
function watching(m, dt) {
	// an act has everybody's eyes
	if (m.sec.act !== null) return m.gaze = m.sec.pose.origin[0];
	m.bored -= dt;
	if (m.bored < 0) { m.bored = random(1.5, 5); m.gaze = m.mark?.watch !== undefined && Math.random() < .6 ? m.mark.watch : null; }
	return m.gaze ?? (hand.seen ? hand.x : m.x);
}
function face(m, s, moving, dt) {
	const seen = m.gaze ?? (hand.seen ? hand.x : m.x), high = m.gaze === null && hand.seen ? s.rect.top + s.floor + m.y - s.unit * .5 - hand.y : 0;
	m.look += ((moving ? .4 : clamp((seen - m.x) / 260, -1, 1)) - m.look) * toward(9, dt);
	m.up += ((moving ? 0 : clamp(high / 240, -1, 1)) - m.up) * toward(9, dt);
	m.smile += ((idle(m) && !moving || m.arms > .5 ? 1 : .2) - m.smile) * toward(6, dt);
	m.apart += ((m.st === "on" && m.level ? 1 : 0) - m.apart) * toward(12, dt);
	m.seated += ((m.st === "sit" ? 1 : 0) - m.seated) * toward(12, dt);
	if (!calm) m.blink -= dt;
	if (m.blink < -.12) m.blink = random(1.6, 6);
	// (a pause in the middle of a blink opens the eyes again: nobody sleeps in a still picture)
	const lid = m.blink < 0 && !calm ? 1 : m.st === "blow" && m.blow > .5 ? 1 : m.arms > .5 ? 0 : .16;
	// (at once: half a lid over an eye looks sly, even in one picture)
	m.lid = lid;
}

/** Seconds a kick takes, from the first step to standing still again, and for how many of them the eyes and the leg follow the ball. */
const KICK = 1.15, FOLLOW = .7;
/** A kick at the object: up to it with the leg behind, the boot swung through, and back to one's mark without losing sight of it. Says whether it is still on. */
function kick(m, s, S, dt) {
	const { kick, mark } = m;
	if (!kick) return false;
	if (m.st !== "free" || !mark || calm || kick.t > KICK) { m.kick = null; return false; }
	const { way } = kick, before = kick.t, t = kick.t += dt, [ball] = s.pose.origin;
	if (t < SWING) kick.ball = ball;
	const up = ease(t / SWING), back = ease(t / (SWING * .6)), through = ease((t - SWING * .6) / (SWING * .5)), home = ease((t - FOLLOW) / (KICK - FOLLOW));
	m.x = mix(mix(kick.x, kick.ball - way * (s.stage.half - S * .1), up), mark.x, home) - way * S * .25 * back * (1 - through);
	m.z = mix(mix(kick.z, s.stage.z + S * .3, up), mark.z, home);
	m.yaw += (way * 1.15 - m.yaw) * toward(16, dt);
	m.gaze = ball;
	// the swinging boot is behind at three quarters of a stride, lifted at half of it and in front at a quarter; it is always the one further from the reader
	m.stride = Math.PI * (mix(1.5, .5, through) + 2 * home + (way < 0 ? 1 : 0));
	m.run = 1.7 * back * (1 - ease((t - FOLLOW * .8) / .2)) + 2.4 * home * (1 - home);
	if (before < SWING && t >= SWING) { m.squashing += 3; noise("land", m.x); }
	return true;
}
/** Turned to what is behind, but not quite: a cheek still shows. */
const AWAY = 2.7;
export function moveWorker(m, dt) {
	const s = m.sec, S = s.unit, speed = clamp(400 + s.w * .35, 500, 950);
	m.wait -= dt;
	const [x, z, haste] = s !== world.active && m.st !== "toss" ? leave(m, s) : work(m, s, S, dt);
	const kicking = kick(m, s, S, dt);
	let v = 0;
	if (calm && x !== null) Object.assign(m, { x, z });
	else if (x !== null && !kicking) {
		const d = x - m.x, way = Math.sign(d), step = Math.min(Math.abs(d), speed * haste * dt);
		if (Math.abs(d) > 3) { m.x += way * step; v = way * step / dt; m.yaw += (way * 1.02 - m.yaw) * toward(12, dt); }
		m.z += clamp(z - m.z, -S * 3.4 * dt, S * 3.4 * dt);
	}
	const moving = Math.abs(v) > 20;
	if (!kicking) m.run += ((moving ? 1 : 0) - m.run) * toward(14, dt);
	if (moving) m.stride += dt * clamp(Math.abs(v) / S * 1.7, 9, 21);
	else if (!kicking) m.yaw += ((m.st === "blow" ? 1.15 : m.mark?.away ? AWAY : clamp((watching(m, dt) - m.x) / (m.mark ? 200 : 500), -.75, .75)) - m.yaw) * toward(5, dt);

	m.vy += S * 22 * dt;
	m.y = m.st === "climb" || m.st === "place" ? m.climbing : Math.min(m.ground, m.y + m.vy * dt);
	if (m.y >= m.ground) {
		if (m.vy > S * 1.2) { m.squashing -= 2.2; if (m.st === "tumble") noise("land", m.x); }
		m.vy = 0;
		// now and then somebody idle jumps for joy
		if ((m.st === "free" || m.st === "on" && m.level >= 4) && !moving && !kicking && !calm && Math.random() < dt * .09) m.vy = -S * random(2.2, 3.6);
	}
	m.squashing += (-260 * m.squash - 15 * m.squashing) * dt;
	m.squash = clamp(m.squash + m.squashing * dt, -.32, .3);
	m.arms += ((armsUp(m, S) ? 1 : 0) - m.arms) * toward(18, dt);
	m.open += ((m.has.length ? 0 : 1) - m.open) * toward(18, dt);
	face(m, s, moving, dt);
	if (m.job?.st === "carried" && m.st !== "lift") hoist(m, s, S, v / speed, dt);
}
