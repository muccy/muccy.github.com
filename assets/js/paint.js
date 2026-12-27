// One picture of a section: every object becomes a rectangle for the graphics card, from the back to the front.
import { euler } from "./util.js";
import { UPRIGHT, begin, canvas, finish, grid, put } from "./gpu.js";
import { KIND, LIGHT } from "./shaders.js";
import { cut } from "./glyphs.js";
import { FLAT, lookAt, solid } from "./looks.js";
import { GRID, HALF } from "./things.js";
import { DISTANCE, crewOf, hand, projection, sections, team, world } from "./world.js";
import { seat } from "./acts.js";
import { shreds } from "./letters.js";

const TILT = .30;
/** How far behind a letter the wall is: closer for a small one, or its shadow would be as big as itself (shaders.js gets it with each letter). */
const wallOf = l => Math.min(46, l.size * .24);
/** A letter higher than this above the floor, in letter sizes, leaves no shadow on it, nor does one that has another line or the object under it: it would look like a word nobody can read, or a stain. */
const HIGH = 1.2;
const [FALL_X, , FALL_Z] = LIGHT.floor, [WALL_X, WALL_Y] = LIGHT.wall;
/** How many pixels per CSS pixel: as many as the screen has, and a few more on a coarse one, up to what a good graphics card draws comfortably; for the others there is pace.js. */
export const density = () => Math.min(Math.max(devicePixelRatio || 1, 1.5), 2, Math.sqrt(7e6 / (innerWidth * innerHeight))) * world.quality;

const SIDES = [-1, 1];
function around(points, margin) {
	const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
	return [Math.min(...xs) - margin, Math.min(...ys) - margin, Math.max(...xs) + margin, Math.max(...ys) + margin];
}

/** Puts a letter's two shadows; returns how to draw the letter itself. */
function letter(s, l, at) {
	const matrix = euler(l.rx, l.ry, l.rz), half = [l.hx * l.k, l.hy * l.k, l.thick * l.k, l.k];
	const ex = half[0] * 1.06 + Math.abs(l.shear), ey = half[1] * (1 + Math.abs(l.squash));
	const corners = SIDES.flatMap(a => SIDES.map(b => [l.x, l.y, l.z].map((v, i) => v + matrix[0][i] * a * ex + matrix[1][i] * b * ey)));
	const state = [l.shear, l.squash, l.flash, wallOf(l)];
	const shadow = (kind, box) => put(box, [l.x, l.y, l.z, kind], matrix, half, l.atlas, state);
	const looks = [l.x - ex, l.x + ex].map(x => lookAt(s.edges, x));
	if (l.z < 40 && looks.some(solid)) shadow(KIND.LETTER_ON_WALL, around(corners.map(([x, y, z]) => { const k = z + wallOf(l); return at(x + WALL_X * k, y + WALL_Y * k, -wallOf(l)); }), 20));
	if ((l.z > 6 || looks.some(look => look !== FLAT && !solid(look))) && s.floor - l.y - l.hy < HIGH * l.size && !(l.st === "set" && (l.row < s.letters[s.letters.length - 1].row || !s.hero && !s.stage.beside))) shadow(KIND.LETTER_ON_FLOOR, around(corners.map(([x, y, z]) => { const k = Math.max(0, s.floor - y); return at(x + FALL_X * k, s.floor, z + FALL_Z * k); }), 70));
	const box = around(corners.flatMap(p => SIDES.map(q => at(...p.map((v, i) => v + matrix[2][i] * q * half[2] * 1.4)))), 3);
	return { z: l.st === "carried" ? l.z - .5 : l.z, order: 0, draw: () => put(box, [l.x, l.y, l.z, KIND.LETTER], matrix, half, l.atlas, state) };
}
function worker(s, m, at) {
	const S = s.unit, y = s.floor + m.y, c = at(m.x, y, m.z), k = DISTANCE / (DISTANCE - m.z) * S;
	return {
		// (whoever kicks something is beside it, and the boot is seen)
		z: Math.max(m.z, m.kick ? 0 : -Infinity) + (m.st === "on" || m.st === "climb" ? -m.y * .004 : 0), order: 0,
		draw: () => put([c[0] - k * .68, c[1] - k * 1.42, c[0] + k * .68, c[1] + k * .26], [m.x, y, m.z, KIND.WORKER], euler(TILT, m.yaw, 0),
			[m.puff, m.tall, m.stout, S], [m.blow, m.smile, m.shade, m.seated], [m.run, m.squash, m.up, m.stride], [m.arms + 2 * Math.round(m.open * 32) + 128 * Math.round(m.apart * 32), m.look, m.lid, m.lead ? 2 : m.glasses ? 1 : 0]),
	};
}
function cube([x, y, z], half, tint, matrix, { flash = 0, ghost = 0, front = z, order = 0 } = {}, at) {
	const e = half * 1.75, back = [y - half * 1.05, z - half * 1.45];
	// seen from above, the far edge of its top is higher on the screen than the near one
	const box = around([at(x - e, y - e, z + half), at(x + e, y + e, z + half), at(x - e, ...back), at(x + e, ...back)], 2);
	return { z: front, order, draw: () => put(box, [x, y, z, KIND.CUBE], matrix, undefined, undefined, [0, ghost, flash, tint], [half, 0, 0, 0]) };
}
/** A soft round shadow on the floor, under something at this height. */
function shade(s, x, y, z, reach, size, at) {
	put(around(SIDES.flatMap(i => SIDES.map(j => at(x + i * reach, s.floor, z + j * reach))), 2), [x, y, z, KIND.SOFT_SHADOW], UPRIGHT, [0, 0, 0, size]);
}

/** The shadow of what somebody carries: one for all of it, or those of its cubes would add up to a stain. */
function burden(s, { has }, at) {
	const mean = i => has.reduce((sum, b) => sum + b[i], 0) / has.length, x = mean("x"), low = Math.max(...has.map(b => b.y)) + s.cube, wide = Math.max(...has.map(b => Math.abs(b.x - x))) + s.cube;
	shade(s, x, low, mean("z"), wide * 1.4 * (1 + Math.max(0, s.floor - low) * .012), wide * 2.6, at);
}

/** The cubes behind the gaps, and those inside the parts that come apart, where everything around them is in place. */
const stuffed = s => s.stuffing.filter(({ next }) => next.every(b => b.st === "set"));
const cells = new Uint8Array(GRID ** 3);
/** Tells the graphics card which cells of the object are full, when that has changed. */
function fill(s) {
	const solid = s.cubes.filter(b => b.st === "set").concat(stuffed(s));
	const state = s.cubes.map(b => b.st === "set" ? b.live ? `${b.live.map(v => Math.round(v * 4))}` : 1 : 0).join();
	if (state === s.filled) return;
	s.filled = state;
	cells.fill(0);
	for (const b of solid) {
		const [x, y, z] = b.cell.map((v, i) => Math.round(v + (b.live?.[i] || 0)));
		if (Math.abs(x) <= HALF && Math.abs(z) <= HALF && y >= 0 && y < GRID) cells[((z + HALF) * GRID + y) * GRID + x + HALF] = 255;
	}
	s.grid = grid(cells, s.grid);
}
/** The cubes of the object, its drawing where one is missing, and their shadows. */
function thing(s, at, bare, eye) {
	const half = s.cube, things = [], { matrix, origin } = s.pose,
		// under a title the act passes behind the letters, never over them
		front = s.act !== null && !s.stage.beside ? -1 : s.stage.z + s.stage.radius;
	fill(s);
	const reach = Math.max(s.stage.radius, s.stage.half) * 1.3, high = s.stage.high * 1.1 + Math.max(0, s.floor - origin[1]);
	put(around([[-reach, 0], [reach, 0], [-reach, high], [reach, high]].flatMap(([x, h]) => SIDES.map(j => at(origin[0] + x + FALL_X * h, s.floor, origin[2] + j * reach + FALL_Z * h))), 10), [...origin, KIND.OBJECT_ON_FLOOR], UPRIGHT);
	const depth = place => ({ front, order: -Math.hypot(...place.map((v, i) => v - eye[i])) });
	for (const b of s.cubes) {
		const place = seat(s, b), home = b.st === "set";
		// the drawing of a cube stays until the cube itself is in its place, even while somebody is carrying it; it is all on one sheet, that stands in the middle
		if (!home && b.inPlan) { const spot = seat(s, { ...b, Z: 0 }); things.push(cube(spot, half, b.tint, matrix, { ghost: 1, ...depth(spot) }, at)); }
		if (home || b.st === "spec") { [b.x, b.y, b.z] = place; b.seen = at(...place); }
		if (b.st === "spec") continue;
		if (!bare && b.st === "fall") shade(s, b.x, b.y + half, b.z, half * 1.35 * (1 + Math.max(0, s.floor - b.y - half) * .012), half * 3.6, at);
		// what is being put in its place is behind the cubes that are nearer, as soon as it is no longer in front of all of them
		const here = [b.x, b.y, b.z], among = home || b.st === "place" && b.z < front;
		things.push(cube(here, half, b.dyed ?? b.tint, home ? matrix : euler(b.rx, b.ry, b.rz), { flash: b.flash, ...(among && depth(here)) }, at));
	}
	if (!bare) for (const m of crewOf(s)) if (m.has.length) burden(s, m, at);
	for (const b of stuffed(s)) { const place = seat(s, b); things.push(cube(place, half, b.dyed ?? b.tint, matrix, depth(place), at)); }
	return things;
}
/** What is left of a burst letter: fourteen crumbs that fly outwards and fall. */
const crumbs = (f, at) => Array.from({ length: 14 }, (_, i) => {
	const a = i * 2.4, r = f.radius * (.4 + f.t * 1.5 * (.6 + i % 3 * .2));
	return cube([f.x + Math.cos(a) * r, f.y + Math.sin(a) * r + f.t * f.t * 60, 30], Math.max(.6, f.radius * .09 * (1 - f.t)), f.tint, euler(a + f.t * 4, 0, a), { flash: .2 }, at);
});

const NOWHERE = [0, 1e6, 0];
const sizeOf = (s, D) => [Math.round(s.w * D), Math.round(s.height * D)];
/**
 * Leaves the picture on the graphics card's canvas and returns its size in pixels.
 * rows: the only pixel rows to draw. bare: only the object and the team with the shadows under them, without ground and letters (tools/stills.js).
 */
export function compose(s, D, { rows, bare = false } = {}) {
	const [width, height] = sizeOf(s, D), { eye, at } = projection(s), S = s.unit, scene = [];
	begin(width, height);
	if (!bare) {
		put([0, 0, s.w, s.height], [0, 0, 0, KIND.GROUND], UPRIGHT);
		for (const l of s.letters) if (l.empty > .02 && l.atlas)
			put([l.X - l.hx, l.Y - l.hy, l.X + l.hx, l.Y + l.hy], [l.X, l.Y, 0, KIND.HOLLOW], UPRIGHT, [l.hx, l.hy, l.thick, 1], l.atlas, [0, 0, l.empty, 0]);
		for (const l of s.letters) if (l.st !== "spec" && l.atlas && l.x + l.hx > -60 && l.x - l.hx < s.w + 60) scene.push(letter(s, l, at));
	}
	const crew = team.filter(m => m.sec === s && m.x > -S && m.x < s.w + S);
	if (s.cubes.length) scene.push(...thing(s, at, bare, eye));
	for (const m of crew) if (!(m.st === "on" && m.level) && !m.seat) shade(s, m.x, s.floor + m.y, m.z, S * .62 * (1 - m.y * .012), S, at);
	for (const f of shreds) if (f.s === s) scene.push(...crumbs(f, at));
	for (const m of crew) scene.push(worker(s, m, at));
	scene.sort((a, b) => a.z - b.z || a.order - b.order);
	for (const { draw } of scene) draw();
	finish(width, height, rows || [0, height], s.atlas, s.grid, {
		Room: [s.w, s.height], Floor: s.floor, Eye: eye, Hand: [hand.x - s.rect.left, hand.y - s.rect.top], Edges: s.edges, Dawn: s.dawn, Density: D,
		Title: [s.titleLeft, s.titleRight], Pad: s.id === "blogo" ? s.ruled : 0, ...s.colours,
		ObjectAt: s.pose?.origin || NOWHERE, ObjectTurn: (s.pose?.matrix || UPRIGHT).flat(), CellSize: s.cell || 1,
	});
	return [width, height];
}

const isSize = ({ canvas }, width, height) => canvas.width === width && canvas.height === height;
/** Gives the section's own canvas this size, if it has another; says whether it had, because then it is blank. */
export function resize(s, width, height) {
	if (isSize(s, width, height)) return false;
	Object.assign(s.canvas, { width, height });
	return true;
}
/** What is drawn above and below the window, as a share of it: the browser scrolls before it asks for a new picture. */
const SPARE = .25;
/** How many windows away a section is too far to be reached by the next picture. */
const FAR = 3;
/** What went wrong while letters were being cut: nobody was waiting for them. */
let broken;
/** resting: nothing moves but what is on the stage (quiet in show.js), so the rest of the picture is still good. */
export function paint(resting = false) {
	if (broken) throw broken;
	let ahead = false;
	for (const s of sections) {
		if (s.rect.bottom < -FAR * innerHeight || s.rect.top > (1 + FAR) * innerHeight) drop(s);
		if (s.visible) cut(s).catch(error => { broken = error; });
		// what comes next is drawn before it is seen, one section for each picture
		else if (!s.nearby || ahead || s.shownOnce && isSize(s, ...sizeOf(s, density()))) continue;
		// the plain title stays until its letters can take its place
		if (!s.shownOnce && (!s.atlas || s.cutting)) continue;
		const D = density(), [width, height] = sizeOf(s, D), blank = resize(s, width, height) || !s.shownOnce, spare = resting ? 0 : innerHeight * SPARE;
		const from = blank ? 0 : Math.max(0, Math.floor((-s.rect.top - spare) * D)), to = blank ? height : Math.min(height, Math.ceil((innerHeight - s.rect.top + spare) * D), resting ? Math.ceil(s.end * D) : height);
		if (from >= to) continue;
		ahead ||= !s.visible;
		compose(s, D, { rows: [from, to] });
		s.pen.drawImage(canvas, 0, canvas.height - height + from, width, to - from, 0, from, width, to - from);
		reveal(s);
	}
}
/** From now on the canvas shows the title, and the text underneath is only for readers and robots. */
export function reveal(s) {
	if (s.shownOnce) return;
	s.shownOnce = true;
	s.el.classList.add("drawn");
}
/** A drawing left far behind gives its memory back, and the page is as it was under it until it is made again. */
function drop(s) {
	resize(s, 0, 0);
	s.shownOnce = false;
	s.el.classList.remove("drawn");
}
