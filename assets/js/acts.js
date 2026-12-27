// What an object does once it is built: a short act of its own, now and then, and whenever the pointer comes near.
// An act gives, for a moment t (in seconds), the pose of the whole object and where each cube has gone. Lengths are cubes, y up.
import { calm, clamp, ease, euler, narrow } from "./util.js";
import { noise } from "./sound.js";
import { DISTANCE, EYE, crewOf, world } from "./world.js";
import { BARS, COLOURS, LOW, PART, SCREEN } from "./things.js";

const dye = letter => COLOURS.indexOf(letter);
/** A leap from a to b, 0 at both ends and 1 in the middle. */
const leap = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return 4 * k * (1 - k); };
/** Three bounces, each lower than the one before, from second a on. */
const bounce = (t, a, high, long) => high * leap(t, a, a + long) + high * .34 * leap(t, a + long, a + long * 1.6) + high * .09 * leap(t, a + long * 1.6, a + long * 1.92);
const hold = (t, a, b, soft) => ease((t - a) / soft) * (1 - ease((t - b) / soft));

/** Black or white, with nothing regular about it. */
const noisy = (x, y, n) => { const v = Math.sin(x * 12.9898 + y * 78.233 + n * 37.719) * 43758.5453; return v - Math.floor(v) > .5; };
/** What is on: rows from the top, one letter per cube. */
const PROGRAMMES = [
	["BBBBBBBBB", "BWWBBBWWB", "BWWBBBWWB", "BBBBBBBBB", "BWBBBBBWB", "BBWWWWWBB"],
	["PPPPPPPPP", "PPPWPPPPP", "PPPWWWPPP", "PPPWWWWWP", "PPPWWWPPP", "PPPWPPPPP"],
	["WWWWWWWWW", "WWRRWRRWW", "WRRRRRRRW", "WWRRRRRWW", "WWWRRRWWW", "WWWWRWWWW"],
];

/** Radius of the football, in cubes. */
const BALL = 5.3;
/** Seconds from a player's first step to the moment the boot meets the ball. */
export const SWING = .4;
/** What has been kicked along the floor leaves at once and slows down. */
const roll = (t, a, b) => 1 - (1 - clamp((t - a) / (b - a), 0, 1)) ** 2;
/** lasts: seconds; pose(t, far): up, roll, pitch, yaw, around the height "pivot", and how far across the stage, up to "far", where a player waits for it; kicks: when it is hit by whoever is nearest; cube([x, y, z, colour], t): [dx, dy, dz, dye]; lands: when it touches the floor; peak: how high it leaps, kept lower where there is less room, under a title or the edge of the section; tilt: how much higher than that a corner gets while it turns; wide: another act, for where the stage is as wide as the page. */
const ACTS = {
	// the layers spring apart, and drop back one after the other
	imagonist: { lasts: 1.9, peak: 3.1, lands: [1.0, 1.15, 1.3, 1.45], cube: (cell, t) => {
		const layer = PART.imagonist(cell);
		return [0, layer * .62 * ease(t / .35) * (1 - clamp((t - .55 - layer * .09) / .42, 0, 1) ** 2), 0];
	} },
	// the cork pops, and the glass fills again from the bottom
	tannico: { lasts: 3.4, peak: 4.2, lands: [1.15], cube: ([x, y, , c], t) => {
		if (x === -3 && y === 10) return [0, bounce(t, .15, 4.2, 1), 0];
		const wine = x > 0 && c === "V" && y > 2;
		return [0, 0, 0, wine && t > .3 && t < 1.4 + (y - 3) * .55 ? dye("W") : undefined];
	} },
	// somebody changes channel
	fascino: { lasts: 6.2, lands: [], pose: t => ({ roll: .05 * Math.sin(t * 26) * (1 - ease(t / .5)) }), cube: ([x, y, z, c], t) => {
		const column = x - SCREEN.x, row = SCREEN.high - 1 - (y - SCREEN.y);
		if (z !== 1 || column < 0 || column >= SCREEN.wide || row < 0 || row >= SCREEN.high) return null;
		const n = Math.floor(t / 1.9), now = t % 1.9;
		if (now < .22) return [0, 0, 0, dye(noisy(x, y, Math.floor(t * 18)) ? "W" : "K")];
		return [0, 0, 0, dye(n < PROGRAMMES.length ? PROGRAMMES[n][row][column] : BARS[column] || c)];
	} },
	// kicked up, it spins and bounces; where there is room for a match: the lead rolls it to the left, it is crossed over to the right, and passed back
	tmw: {
		lasts: 2.9, peak: 5.2, pivot: 5.5, kicks: [.45], lands: [1.4, 1.97, 2.27], pose: t => ({ up: bounce(t, .45, 5.2, .95), pitch: -Math.PI * 2 * roll(t, .45, 2.7) }),
		wide: { lasts: 5, peak: 4.6, pivot: 5.5, kicks: [.45, 1.7, 3.6], lands: [2.95, 3.3], pose: (t, far) => {
			const across = far * (2 * clamp((t - 1.7) / 1.25, 0, 1) - roll(t, .45, 1.65) - roll(t, 3.6, 4.9));
			return { across, roll: across / BALL, up: 4.6 * leap(t, 1.7, 2.95) + .6 * leap(t, 2.95, 3.3) };
		} },
	},
	// three dots: somebody is typing
	blogo: { lasts: 3.6, lands: [], cube: ([x, , z, c], t) => c === "W" && z === 0 ? [0, 0, .9 * Math.max(0, Math.sin(t * 5.2 - (x + 3) * .3)) * hold(t, 0, 3.2, .3)] : null },
	// the crown never sits quite still
	spk: { lasts: 2.3, peak: 2.6, lands: [1.05, 1.6], pose: t => ({ roll: .10 * Math.sin(t * 7) * Math.exp(-t * 1.4) }), cube: (cell, t) => PART.spk(cell) ? [0, bounce(t, .1, 2.6, .9), 0] : null },
	// thrown in the air, as on the day; under a title there is less room to rise, so it tumbles a little more, but never so far that only its edge is seen
	ds: { lasts: 2.4, peak: 7, pivot: 2, lands: [1.5, 2.1], pose: t => ({ up: bounce(t, .15, 7, 1.3), yaw: Math.PI * 2 * ease((t - .15) / 1.3), pitch: (narrow() ? .6 : .5) * leap(t, .15, 1.45) }) },
	// lift-off, a while in the air, and back on its own flame
	good: { lasts: 5.6, peak: 8, lands: [4.9], pose: t => {
		const shake = hold(t, .1, 1.0, .2) * .03 * Math.sin(t * 70);
		return { roll: shake, up: 8 * ease((t - .8) / 1.6) * (1 - ease((t - 3.1) / 1.8)) + .3 * Math.sin(t * 5) * hold(t, 1.6, 3.4, .5) };
	}, cube: ([x, y, z], t) => y < 3 && Math.abs(x) < 3 && Math.abs(z) < 3 ? [0, t > .2 && t < 4.9 ? -.8 * Math.abs(Math.sin(t * 31 + x * 2 + z)) * (2 - y) * hold(t, .9, 4.4, .4) : 0, 0, t > .2 && t < 4.9 ? dye(["Y", "O", "R"][Math.abs(Math.floor(t * 14) + x + z + y) % 3]) : undefined] : null },
	// the apple is what one learns from
	background: { lasts: 2.0, peak: 3.4, lands: [.95, 1.35], cube: (cell, t) => [0, PART.background(cell) ? bounce(t, .1, 3.4, .85) : 0, 0] },
	// it hops as if it could not wait to be sent, and the seal beats
	contact: { lasts: 2.4, peak: 1.8, tilt: .5, pivot: 5, lands: [.62], pose: t => ({ up: 1.8 * leap(t, .1, .62), roll: .10 * leap(t, .1, .62) }), cube: ([, , , c], t) => c === "R" ? [0, 0, .75 * (leap(t, .8, 1.05) + leap(t, 1.15, 1.45) + leap(t, 1.8, 2.05))] : null },
};
const scriptOf = s => !narrow() && ACTS[s.id].wide || ACTS[s.id];
/** Seconds from the end of an act to the next, and how many acts an object does by itself: then it leaves the reader in peace, unless somebody asks. */
const REST = 9, ENCORES = 2;

/** Starts the object's act, unless it is already on or the object is not whole. */
export function act(s) {
	if (calm || !s.built || s.act !== null || !s.cubes.length) return;
	s.act = 0;
	s.leap = headroom(s, scriptOf(s), s.cell);
}

/** The least distance of an act from the upper edge of its section, in pixels. */
const MARGIN = 12;
/** How much of its leap an object can do, from where its cubes are at rest: seen from above, what is far back is higher on the screen. */
function headroom(s, { peak, tilt = 0 }, size) {
	if (!peak) return 1;
	const { beside } = s.stage, top = beside ? MARGIN : s.base;
	const room = Math.min(...s.cubes.map(b => {
		const [, y, z] = seat(s, b);
		return y - s.cube - (s.floor - EYE) - (top - s.floor + EYE) * (DISTANCE - z + s.cube) / DISTANCE;
	}));
	return clamp((room / size - tilt) / peak, beside ? 0 : .3, 1);
}
/** The players who are passed the ball: how far from the middle of the stage, as a share of half the pitch. */
export const WING = .62;
/** Whoever is nearest to the object goes and gives it a kick (crew.js). */
function kick(s) {
	const [x] = s.pose.origin, crew = crewOf(s).filter(m => m.st === "free" && m.kick === null && m.mark?.watch !== undefined && Math.abs(m.x - m.mark.x) < 8);
	if (!crew.length) return;
	const m = crew.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a);
	m.kick = { t: 0, way: Math.sign(x - m.x) || 1, x: m.x, z: m.z, ball: x };
}
const STILL = { across: 0, up: 0, roll: 0, pitch: 0, yaw: 0 };
/** Moves the act on and works out where the object stands: its rotation, and the point of the floor its cubes are counted from. */
export function moveObject(s, dt, turn) {
	const script = scriptOf(s), size = s.cell, { stage } = s;
	if (!s.built) { s.act = null; s.rest = 1.6; s.acts = 0; } else if (s.act === null && s === world.active && s.acts < ENCORES && (s.rest -= dt) < 0) act(s);
	if (s.act !== null) {
		const before = s.act;
		s.act += dt;
		for (const moment of script.lands) if (before < moment && s.act >= moment) noise("land", stage.cx);
		for (const moment of script.kicks || []) if (before < moment - SWING && s.act >= moment - SWING) kick(s);
		if (s.act >= script.lasts) { s.act = null; s.rest = REST; s.acts++; }
	}
	const far = Math.max(0, stage.pitch * WING - stage.half - s.unit * .12) / size;
	const on = s.act !== null, { across = 0, up = 0, roll = 0, pitch = 0, yaw = 0 } = on && script.pose?.(s.act, far) || STILL;
	const matrix = euler(pitch, turn + yaw, roll), pivot = (script.pivot || 0) * size, low = LOW[s.id] || 1;
	for (const axis of matrix) axis[1] *= low; // after the turn, so that it stays round while it rolls
	// it turns around its pivot, which is that high above the floor
	const origin = [stage.cx + across * size + matrix[1][0] * pivot, s.floor - pivot * low + matrix[1][1] * pivot - up * size * s.leap, stage.z + matrix[1][2] * pivot];
	s.pose = { matrix, origin };
	for (const b of s.cubes.concat(s.stuffing)) {
		const moved = on && script.cube?.(b.cell, s.act) || null;
		if (moved?.[1] > 0) moved[1] *= s.leap;
		b.live = moved && (moved[0] || moved[1] || moved[2]) ? moved : null;
		b.dyed = moved?.[3];
	}
}
/** Where a cube belongs right now. */
export function seat(s, b) {
	const { matrix, origin } = s.pose, size = s.cell, [dx, dy, dz] = b.live || [0, 0, 0], local = [b.X + dx * size, b.Y - dy * size, b.Z + dz * size];
	return origin.map((v, i) => v + matrix[0][i] * local[0] + matrix[1][i] * local[1] + matrix[2][i] * local[2]);
}
