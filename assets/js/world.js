// What there is on the page, and where: the sections, the team, the visitor's hand. Everything here changes while the show runs.
import { $, calm, clamp, random } from "./util.js";
import { coloursOf, looksBetween } from "./looks.js";

/** The workers of a formation, as many as the people of the real team; the lead makes one more. */
export const TEAM = 15;
/** The eye is this far in front of the letters and this high above the floor. */
export const DISTANCE = 2300, EYE = 1380;
/** How fast whatever is dropped gets faster, in pixels per second, each second. */
export const GRAVITY = 2300;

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
	/** milliseconds in front of the reader that the first picture may take: the sections below stay empty until then */
	patience: 12000,
	/** the browser has taken the graphics card away */
	paused: false,
	/** somebody has to go somewhere else than where they stand */
	restless: true,
};
/** The visitor's hand, in window coordinates (where it is supposed to be until it is seen), the letter it is on, and the section whose object it is on. */
export const hand = { x: innerWidth * .35, y: innerHeight * .25, seen: false, letter: null, object: null };

/**
 * A section. Lengths are CSS pixels from its top left corner; z comes towards the reader.
 * letters and cubes have a state "st": letters spec, grow, rise, set, fall, carried, fly; cubes spec, carried, place, set, fall.
 * stuffing: cubes seen only through the gaps between the others; nobody carries them, they are there when their neighbours are.
 * "spec" is what has been asked for and is not there yet, "set" is what is in its place.
 */
export const sections = [...document.querySelectorAll("section")].map((el, n) => {
	const hero = n === 0, title = $("h1, h2", el), looks = hero ? looksBetween(Infinity, Infinity) : looksBetween(+el.dataset.from, +el.dataset.to);
	return {
		el, n, id: el.id, hero, title, colours: coloursOf(el, looks),
		/** where the object is on wide screens: on the right of the title unless the page says "left" of it, or in the "middle", under it: then the stage is as wide as the page */
		staging: el.dataset.stage || "right",
		/** where the stage ends and the text begins: from here down nothing ever moves */
		end: 0,
		from: +el.dataset.from, looks,
		/** how many of its looks have arrived, how long ago the last did, and how far each has wiped across (0 to 1) */
		shown: 0, since: 0, wipe: [], edges: [0, 0, 0, 0],
		/** size: of the title's letters; no other title is bigger than the first page's on a phone */
		letters: [], cubes: [], stuffing: [], size: 0,
		/** on the first page of a low window, where the team's room begins beside the title; 0 when the team is under it */
		aside: 0,
		/** the side of a cell of the object, and half the side of the cube in it */
		cell: 0, cube: 0,
		/** the object: where it stands, how far into its act it is, how long until the next and how many it has done, how much of its leap there is room for, which cells the light knows of */
		pose: null, act: null, rest: 0, acts: 0, leap: 1, grid: null, filled: "",
		/** which formation the team makes; how much of the studio's light is on */
		formation: 0, dawn: hero && !calm ? 0 : 1,
		/** seconds of cheering left; seconds before the team stands up again after a fall */
		party: 0, pause: 0,
	};
});
export const hero = sections[0];

/** Nobody is quite like anybody else: how tall and how stout they are, the shade of their blue, who wears glasses. */
const BUILDS = [[1, 1, 0], [.90, 1.06, .7], [1.08, .95, -.5], [.95, 1.0, .3], [1.12, .93, .5], [.88, 1.10, -.3], [1.03, 1.02, .8], [.97, .94, -.7]];
const GLASSES = new Set([2, 5, 11]);
/**
 * A worker; the last one is the lead, with the yellow helmet, who builds like the others and stands beside the formation.
 * y is up from the floor and negative; ground is what is under the feet: the floor, a letter, or somebody's helmet.
 */
export const team = Array.from({ length: TEAM + 1 }, (_, i) => {
	const lead = i === TEAM, [tall, stout, shade] = lead ? [1.12, 1, 0] : BUILDS[i * 5 % BUILDS.length];
	return {
		i, lead, tall, stout, shade, glasses: GLASSES.has(i), sec: hero, st: "free", wait: 0,
		x: innerWidth + 40 + i * 12, y: 0, z: 60, vy: 0, yaw: -1, ground: 0,
		/** squash and its speed, arms up, and open if they hold nothing, running, stride, cheeks and mouth, sitting */
		squash: 0, squashing: 0, arms: 0, open: 0, apart: 0, run: 0, stride: i, puff: 0, blow: 0, seated: 0,
		/** the face: eyes aside and up, eyelids, smile */
		look: 0, up: 0, lid: 0, smile: 0, blink: random(1, 5),
		/** where to cheer from, once something is built */
		cheer: null,
		/** seconds into a kick */
		kick: null,
		/** where to stand when there is nothing to do, once chosen, and what is worth looking at */
		mark: null, near: random(0, 1), gaze: null, bored: random(1, 5),
		/** a letter to look after, cubes to fetch and in hand, a place in the formation, a letter to sit on */
		job: null, take: [], has: [], spot: null, level: 0, climbing: null, seat: null,
	};
});

export const crewOf = s => team.filter(m => m.sec === s);

/* ---------- what is still missing ---------- */
export const lettersOut = s => s.letters.filter(l => l.st !== "set").length;
export const cubesOut = s => s.cubes.filter(b => b.st !== "set").length;
export const membersOut = s => calm || !s.hero ? 0 : TEAM - team.filter(m => m.sec === s && m.st === "on").length;
export const missing = s => lettersOut(s) + cubesOut(s) + membersOut(s);

/** Where on the floor a worker keeps, given how close to the reader it likes to stand (0 to 1). */
export const near = (s, m) => s.unit * (1.6 + .7 * m.near);

/** The worker lets go of everything and is free. */
export function release(m) {
	for (const b of m.has.concat(m.take)) { b.by = null; if (b.st === "carried" || b.st === "place") b.st = "spec"; }
	if (m.job) {
		if (m.job.st === "grow") { m.job.st = "spec"; m.job.k = m.job.to = 0; }
		if (m.job.st === "carried") Object.assign(m.job, { st: "fall", vx: 0, vy: 0, vz: 0, wx: 0, rest: 0 });
		m.job.by = null;
	}
	Object.assign(m, { st: "free", wait: 0, job: null, take: [], has: [], spot: null, climbing: null, ground: 0, puff: 0, blow: 0, mark: null, seat: null });
}

/** Point on the canvas of a point in the room. */
export function projection(s) {
	const ex = s.w * .5 + world.sway * s.w * .16, ey = s.floor - EYE;
	return { eye: [ex, ey, DISTANCE], at: (x, y, z) => { const k = DISTANCE / (DISTANCE - z); return [ex + (x - ex) * k, ey + (y - ey) * k]; } };
}
export const inRoom = (s, x, margin) => clamp(x, margin, s.w - margin);
