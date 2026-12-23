// One picture of a section: every object becomes a rectangle for the graphics card, from the back to the front.
import { calm, euler } from "./util.js";
import { UPRIGHT, ZERO, begin, canvas, finish, put } from "./gpu.js";
import { cut } from "./glyphs.js";
import { DISTANCE, hand, projection, sections, team, world } from "./world.js";
import { seat } from "./stage.js";
import { shreds } from "./letters.js";

const TILT = .34, WALL = -46;
/** How many pixels per CSS pixel: as many as the screen has, up to what a graphics card draws comfortably. */
export const density = () => Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (innerWidth * innerHeight))) * world.quality;

const SIDES = [-1, 1];
function around(points, margin) {
	const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
	return [Math.min(...xs) - margin, Math.min(...ys) - margin, Math.max(...xs) + margin, Math.max(...ys) + margin];
}

/** A letter's empty place, its two shadows; returns how to draw the letter itself. */
function letter(s, l, at) {
	const matrix = euler(l.rx, l.ry, l.rz), half = [l.hx * l.k, l.hy * l.k, l.thick * l.k, l.k];
	const ex = half[0] * 1.06 + Math.abs(l.shear), ey = half[1] * (1 + Math.abs(l.squash));
	const corners = SIDES.flatMap(a => SIDES.map(b => [l.x, l.y, l.z].map((v, i) => v + matrix[0][i] * a * ex + matrix[1][i] * b * ey)));
	const state = [l.shear, l.squash, l.flash, l.st === "set" ? 0 : 1];
	const shadow = (kind, box) => put(box, [l.x, l.y, l.z, kind], matrix, half, l.atlas, state, ZERO);
	shadow(4, around(corners.map(([x, y, z]) => { const k = z - WALL; return at(x + .16 * k, y + .36 * k, WALL); }), 20));
	shadow(3, around(corners.map(([x, y, z]) => { const k = Math.max(0, s.floor - y); return at(x + .25 * k, s.floor, z - .42 * k); }), 26));
	const box = around(corners.flatMap(p => SIDES.map(q => at(...p.map((v, i) => v + matrix[2][i] * q * half[2] * 1.4)))), 3);
	return { z: l.st === "carried" ? l.z - .5 : l.z, order: 0, draw: () => put(box, [l.x, l.y, l.z, 1], matrix, half, l.atlas, state, ZERO) };
}
function worker(s, m, at) {
	const S = s.unit, y = s.floor + m.y, c = at(m.x, y, m.z), k = DISTANCE / (DISTANCE - m.z) * S;
	return {
		z: m.z + (m.st === "on" || m.st === "climb" ? -m.y * .004 : 0), order: 0,
		draw: () => put([c[0] - k * .6, c[1] - k * 1.3, c[0] + k * .6, c[1] + k * .2], [m.x, y, m.z, 2], euler(TILT, m.yaw, 0),
			[m.puff, 0, 0, S], [m.blow, 0, 0, 0], [m.run, m.squash, 0, m.stride], [m.arms, m.look, m.blink < 0 ? 1 : 0]),
	};
}
function cube([x, y, z], half, tint, matrix, { flash = 0, ghost = 0, front = z, order = 0 } = {}, at) {
	const e = half * 1.75, box = around([at(x - e, y - e, z + half), at(x + e, y + e, z + half)], 2);
	return { z: front, order, draw: () => put(box, [x, y, z, 7], matrix, ZERO, ZERO, [0, ghost, flash, tint], [half, 0, 0]) };
}
/** A soft round shadow on the floor, under something at this height. */
function shade(s, x, y, z, reach, size, at) {
	put(around(SIDES.flatMap(i => SIDES.map(j => at(x + i * reach, s.floor, z + j * reach))), 2), [x, y, z, 5], UPRIGHT, [0, 0, 0, size], ZERO, ZERO, ZERO);
}

/** The cubes of the object, its drawing where one is missing, and their shadows. */
function thing(s, at, bare) {
	const half = s.cube, things = [], turned = euler(0, s.yaw, 0), front = s.stage.z + s.stage.radius;
	const depth = ([, y, z]) => ({ front, order: z * .86 - y * .5 });
	for (const b of s.cubes) {
		const place = seat(s, b), home = b.st === "set";
		// the drawing of a cube stays until the cube itself is in its place, even while somebody is carrying it
		if (!home && b.inPlan) things.push(cube(place, half, b.tint, turned, { ghost: 1, ...depth(place) }, at));
		if (home || b.st === "spec") { [b.x, b.y, b.z] = place; b.seen = at(...place); }
		if (b.st === "spec") continue;
		if (!bare && (!home || !b.level)) shade(s, b.x, b.y + half, b.z, half * 1.35 * (1 + Math.max(0, s.floor - b.y - half) * .012), half * 3.6, at);
		things.push(cube([b.x, b.y, b.z], half, b.tint, home ? turned : euler(b.rx, b.ry, b.rz), { flash: b.flash, ...(home && depth(place)) }, at));
	}
	return things;
}
/** What is left of a burst letter: fourteen crumbs that fly outwards and fall. */
const crumbs = (f, at) => Array.from({ length: 14 }, (_, i) => {
	const a = i * 2.4, r = f.radius * (.4 + f.t * 1.5 * (.6 + i % 3 * .2));
	return cube([f.x + Math.cos(a) * r, f.y + Math.sin(a) * r + f.t * f.t * 60, 30], Math.max(.6, f.radius * .09 * (1 - f.t)), (f.tint + i) % 5, euler(a + f.t * 4, 0, a), { flash: .2 }, at);
});

/**
 * Leaves the picture on the graphics card's canvas and returns its size in pixels.
 * bare: only the object and the team, without ground, letters and shadows (tools/stills.mjs).
 */
export function compose(s, D, bare = false) {
	const width = Math.round(s.w * D), height = Math.round(s.height * D), { eye, at } = projection(s), S = s.unit, scene = [];
	begin(width, height);
	if (!bare) {
		put([0, 0, s.w, s.height], ZERO, UPRIGHT, ZERO, ZERO, ZERO, ZERO);
		for (const l of s.letters) if (l.empty > .02)
			put([l.X - l.hx, l.Y - l.hy, l.X + l.hx, l.Y + l.hy], [l.X, l.Y, 0, 6], UPRIGHT, [l.hx, l.hy, l.thick, 1], l.atlas, [0, 0, l.empty, 0], ZERO);
		for (const l of s.letters) if (l.st !== "spec" && l.x + l.hx > -60 && l.x - l.hx < s.w + 60) scene.push(letter(s, l, at));
	}
	const crew = team.filter(m => m.sec === s && m.x > -S && m.x < s.w + S);
	if (!bare) for (const m of crew) if (m.st !== "on" || !m.level) shade(s, m.x, s.floor + m.y, m.z, S * .62 * (1 - m.y * .012), S, at);
	if (s.cubes.length) scene.push(...thing(s, at, bare));
	for (const f of shreds) if (f.s === s) scene.push(...crumbs(f, at));
	for (const m of crew) scene.push(worker(s, m, at));
	scene.sort((a, b) => a.z - b.z || a.order - b.order);
	for (const { draw } of scene) draw();
	finish(width, height, s.atlas, {
		R: [s.w, s.height], TY: [s.titleTop, s.titleBottom], Lp: [hand.x - s.rect.left, hand.y - s.rect.top],
		D, t: calm ? 0 : world.time, F: s.floor, E: s.edges, eye,
		Sky: s.colours.sky, Bg: s.colours.bold, Bl: s.colours.boldLetters, Pad: s.id === "blogo" ? 1 : 0, Rib: s.hero ? s.ribbon : 1,
	});
	return [width, height];
}

/** Gives the section's own canvas this size, if it has another. */
export function resize(s, width, height) {
	if (s.canvas.width !== width || s.canvas.height !== height) Object.assign(s.canvas, { width, height });
}
export function paint() {
	for (const s of sections) if (s.visible) {
		cut(s);
		// the plain title stays until its letters can take its place
		if (!s.atlas && !s.shownOnce) continue;
		const [width, height] = compose(s, density());
		resize(s, width, height);
		s.pen.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
		reveal(s);
	}
}
/** From now on the canvas shows the title, and the text underneath is only for readers and robots. */
export function reveal(s) {
	if (s.shownOnce) return;
	s.shownOnce = true;
	s.el.classList.add("drawn");
}
