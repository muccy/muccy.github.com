// What there is on the page, and where: the sections, the team, the visitor's hand. Everything here changes while the show runs.
import { $, calm, clamp, random } from "./util.js";
import { coloursOf, looksBetween } from "./looks.js";

export const TEAM = 15;
/** The eye is this far in front of the letters and this high above the floor. */
export const DISTANCE = 2300, EYE = 1380;

export const world = {
	/** seconds since the show began, and length of the last frame */
	time: 0, dt: 0,
	/** the section the team works in: the one most in view */
	active: null,
	/** the visitor's word, when there is one */
	word: null,
	/** the camera follows the hand sideways, -1 to 1 */
	sway: 0,
	/** share of the full drawing density this machine can keep up with */
	quality: 1,
	/** the browser has taken the graphics card away */
	paused: false,
};
/** The visitor's hand, in window coordinates, and the letter it is on. */
export const hand = { x: innerWidth * .35, y: innerHeight * .25, letter: null };

/**
 * A section. Lengths are CSS pixels from its top left corner; z comes towards the reader.
 * letters and cubes have a state "st": letters spec, grow, rise, set, fall, carried, fly; cubes spec, carried, fly, set, fall.
 * "spec" is what has been asked for and is not there yet, "set" is what is in its place.
 */
export const sections = [...document.querySelectorAll("section")].map((el, n) => {
	const hero = n === 0, title = $("h1, h2", el);
	return {
		el, n, id: el.id, hero, title, colours: coloursOf(el),
		from: +el.dataset.from, looks: hero ? looksBetween(Infinity, Infinity) : looksBetween(+el.dataset.from, +el.dataset.to),
		/** how many of its looks have arrived, how long ago the last did, and how far each has wiped across (0 to 1) */
		shown: 0, since: 0, wipe: [], edges: [0, 0, 0, 0],
		letters: [], cubes: [],
		/** the turntable of the object; which formation the team makes; how much of the ribbon is there */
		yaw: 0, formation: 0, ribbon: 0,
	};
});
export const hero = sections[0];

/** A worker. y is up from the floor and negative; ground is what is under the feet: the floor, or somebody's helmet. */
export const team = Array.from({ length: TEAM }, (_, i) => ({
	i, sec: hero, st: "free", wait: 0,
	x: i % 2 ? innerWidth + 60 + i * 22 : -60 - i * 22, y: 0, z: 60, vy: 0, yaw: 1, ground: 0,
	/** squash and its speed, arms up, running, stride, cheeks and mouth */
	squash: 0, squashing: 0, arms: 0, run: 0, stride: i, puff: 0, blow: 0,
	look: 0, home: (i + .5) / TEAM,
	/** where to stroll next, as shares of the room, and when */
	wx: .5, wz: .5, rove: random(0, 3), blink: random(1, 5),
	/** a letter to look after, cubes to fetch and in hand, a place in the formation */
	job: null, take: [], has: [], spot: null, level: 0, climbing: null,
}));

export const crewOf = s => team.filter(m => m.sec === s);

/* ---------- what is still missing ---------- */
export const lettersOut = s => s.letters.filter(l => l.st !== "set").length;
export const cubesOut = s => s.cubes.filter(b => b.st !== "set").length;
export const membersOut = s => calm || !s.hero ? 0 : TEAM - team.filter(m => m.sec === s && m.st === "on").length;
export const missing = s => lettersOut(s) + cubesOut(s) + membersOut(s);

/** Where on the floor a worker keeps, given how close to the reader it likes to stand (0 to 1). */
export const near = (s, m) => s.unit * (1.75 + .7 * m.wz);

/** The worker lets go of everything and is free. */
export function release(m) {
	for (const b of m.has.concat(m.take)) { b.by = null; if (b.st === "carried") b.st = "spec"; }
	if (m.job) {
		if (m.job.st === "grow") { m.job.st = "spec"; m.job.k = m.job.to = 0; }
		if (m.job.st === "carried") Object.assign(m.job, { st: "fall", vx: 0, vy: 0, vz: 0, wx: 0, rest: 0 });
		m.job.by = null;
	}
	Object.assign(m, { st: "free", wait: 0, job: null, take: [], has: [], spot: null, climbing: null, ground: 0, puff: 0, blow: 0 });
}

/** Point on the canvas of a point in the room. */
export function projection(s) {
	const ex = s.w * .5 + world.sway * s.w * .16, ey = s.floor - EYE;
	return { eye: [ex, ey, DISTANCE], at: (x, y, z) => { const k = DISTANCE / (DISTANCE - z); return [ex + (x - ex) * k, ey + (y - ey) * k]; } };
}
export const inRoom = (s, x, margin) => clamp(x, margin, s.w - margin);
