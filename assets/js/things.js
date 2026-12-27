// The objects the team builds, one per section, in cubes: [x, y, z, colour]. Whole numbers, y up from the floor,
// z towards the reader, x from -12 to 12: the grid the light is worked out on (gpu.js) has no more room.
// Colours are letters: Red Yellow Teal Pink Indigo White blacK Blue Orange browN (M) Green Violet-red Cream Lime.
export const COLOURS = "RYTPIWKBOMGVCL";
/** Cells along each side of the grid. */
export const GRID = 25, HALF = (GRID - 1) / 2;

export const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** Every cell of a box for which colour(x, y, z) gives a letter. */
const carve = (x0, x1, y0, y1, z0, z1, colour) => range(y0, y1).flatMap(y => range(x0, x1).flatMap(x => range(z0, z1).flatMap(z => {
	const c = colour(x, y, z);
	return c ? [[x, y, z, c]] : [];
})));
export const AROUND = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const EDGES = [-1, 1].flatMap(a => [-1, 1].flatMap(b => [[a, b, 0], [a, 0, b], [0, a, b]]));
/** Which part of its object a cube moves with, for the objects that come apart during their act (acts.js). */
export const PART = {
	/** each layer by itself, the upper half of the bun in one piece */
	imagonist: ([, y]) => Math.min(y, 5),
	/** the crown, or the pear */
	spk: ([, , , c]) => c === "Y" || c === "R",
	/** the apple, or the books */
	background: ([, y]) => y > 5,
};
/**
 * Leaves out the cubes that have a neighbour of their own part on every side and along every edge: nobody would ever see them.
 * Those that show only through the gap along an edge, or when the parts are away from each other, get a fifth value, true: they are there, but nobody has to bring them.
 */
const shell = (cells, part = () => 0) => {
	const parts = new Map(cells.map(cell => [cell.slice(0, 3).join(), part(cell)]));
	const around = (cell, places) => places.map(place => parts.get(place.map((v, i) => v + cell[i]).join()));
	return cells.filter(cell => around(cell, [...AROUND, ...EDGES]).some(other => other !== part(cell)))
		.map(cell => around(cell, AROUND).includes(undefined) ? cell : [...cell, true]);
};
const column = (x, from, to, z, c) => range(from, to).map(y => [x, y, z, c]);
/** A round body: one radius per level, from the floor up; colour(x, y, z) dyes it. */
const turned = (radii, colour, dx = 0, up = 0) => radii.flatMap((r, j) => carve(-6, 6, 0, 0, -6, 6, (x, _, z) => Math.hypot(x, z) <= r && colour(x, j, z)).map(([x, , z, c]) => [x + dx, j + up, z, c]));

/** The twelve black patches of a football are where the corners of an icosahedron point. */
const GOLD = (1 + Math.sqrt(5)) / 2, PATCHES = [-1, 1].flatMap(a => [-GOLD, GOLD].flatMap(b => [[0, a, b], [a, b, 0], [b, 0, a]]));
const patch = (x, y, z) => {
	// tilted a little, so that one patch looks at the reader
	const c = Math.cos(.55), n = Math.sin(.55), Y = y * c - z * n, Z = y * n + z * c, far = Math.hypot(x, y, z) * Math.hypot(1, GOLD);
	return PATCHES.some(([a, b, d]) => (a * x + b * Y + d * Z) / far > .93);
};

/** The screen of the television, what it shows at each moment: columns of nine, rows of six from the top. */
export const SCREEN = { x: -4, y: 3, wide: 9, high: 6 };
export const BARS = "WWYBTGPRR";

const THINGS = {
	/** A hamburger. */
	imagonist: () => shell([
		...turned([4.6], () => "O"), ...turned([4.6], (x, _, z) => (x + z) % 5 || z < 3 ? "M" : "Y", 0, 1),
		...turned([5.1], (x, _, z) => Math.abs(x) + Math.abs(z) < 7 && "Y", 0, 2),
		...turned([4.6], () => "R", 0, 3), ...turned([5.1], () => "G", 0, 4),
		...turned([4.8, 4.3, 3.2], (x, y, z) => (y ? y === 1 ? ["-2,3", "2,3", "4,0", "-4,1"] : ["0,3", "0,0", "2,1", "-2,1"] : ["0,4", "4,2"]).includes(`${x},${z}`) ? "C" : "O", 0, 5),
	], PART.imagonist),
	/** A bottle and a glass of red wine. */
	tannico: () => shell([
		...turned([2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 1.5], (x, y, z) => z > 0 && y > 0 && y < 5 && Math.abs(x) < 3 ? y === 3 && Math.abs(x) < 2 ? "V" : "C" : "G", -3),
		...turned([1, 1, 1], (x, y) => y < 2 ? "G" : "V", -3, 7), [-3, 10, 0, "M"],
		...turned([1.5, 0, 0], () => "W", 4), ...turned([1.5, 2.3, 2.3], () => "V", 4, 3), ...turned([2.3], (x, _, z) => Math.hypot(x, z) > 1.5 && "W", 4, 6),
	]),
	/** A television with its test card. */
	fascino: () => [
		...shell(carve(-6, 6, 1, 9, -2, 0, (x, y) => (Math.abs(x) < 6 || y > 1 && y < 9) && "O")).filter(([, , z]) => z > -2),
		...carve(-5, 5, 2, 9, 1, 1, (x, y) => {
			const column = x - SCREEN.x, row = y - SCREEN.y;
			return column >= 0 && column < SCREEN.wide && row >= 0 && row < SCREEN.high ? BARS[column] : y < 9 && Math.abs(x) < 6 && "K";
		}),
		...[-4, 4].map(x => [x, 0, 0, "K"]), ...[-1, 1].flatMap(i => [[i, 10, -1, "K"], [i, 11, -1, "K"], [i * 2, 11, -1, "K"], [i * 2, 12, -1, "K"], [i * 3, 12, -1, "R"]]),
	],
	/** A football. */
	tmw: () => shell(carve(-5, 5, 0, 10, -5, 5, (x, y, z) => Math.hypot(x, y - 5, z) < 5.3 && (patch(x, y - 5, z) ? "K" : "W"))),
	/** A comment being typed. */
	blogo: () => [
		...carve(-5, 5, 3, 10, 0, 0, (x, y) => (Math.abs(x) < 5 || y > 3 && y < 10) && (y === 7 && [-3, 0, 3].includes(x) ? "W" : "P")),
		...carve(-5, 5, 3, 10, -1, -1, (x, y) => (Math.abs(x) < 5 || y > 3 && y < 10) && (Math.abs(x) > 3 || y < 4 || y > 9) && "P"),
		...[[-4, 2], [-3, 2], [-2, 2], [-4, 1], [-3, 1], [-4, 0]].flatMap(([x, y]) => [[x, y, 0, "P"], [x, y, -1, "P"]]),
	],
	/** A pear, with a crown. */
	spk: () => shell([
		...turned([3.2, 4.5, 4.5, 4.5, 4.3, 3.2, 2.3, 2.3, 2.3, 1.5], () => "L"),
		// a small crown, on top of a long neck: its points stand apart, each with its stone
		...turned([2.3], () => "Y", 0, 10),
		...[[2, 0], [0, 2], [-2, 0], [0, -2]].flatMap(([x, z]) => [[x, 11, z, "Y"], [x, 12, z, "R"]]),
		// and a leaf, which is the pear's
		[2, 9, 1, "G"], [3, 9, 1, "G"], [3, 10, 1, "G"], [4, 10, 1, "G"],
	], PART.spk),
	/** A graduation cap. */
	ds: () => shell([
		...turned([2.9, 2.9], () => "I"), ...turned([2.9], () => "K", 0, 2),
		...carve(-4, 4, 3, 3, -4, 4, (x, _, z) => !(x === 4 && z === 4) && (!x && !z || x === z && x > 0 ? "Y" : "K")),
		...column(4, 0, 3, 4, "Y"),
	]),
	/** A rocket: flames, four fins, a window, a red nose. */
	good: () => shell([
		...turned([0, 1, 1.5], (x, y) => y < 2 ? "Y" : "O"),
		...turned([1.5, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3], (x, y, z) => !y ? "K" : y === 1 ? "R" : z === 2 && (y === 4 || y === 5) ? "B" : "W", 0, 3),
		...turned([2.3, 1.5, 1, 0], () => "R", 0, 10),
		...[[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([a, b]) => [[3, 3], [3, 4], [3, 5], [4, 2], [4, 3], [4, 4]].map(([r, y]) => [a * r, y, b * r, "R"])),
	]),
	/** Two books and an apple. */
	background: () => shell([
		...carve(-5, 5, 0, 2, -3, 3, (x, y, z) => y !== 1 || x === -5 ? "I" : z < 3 && x < 5 && "C"),
		...carve(-4, 4, 3, 5, -3, 2, (x, y, z) => y !== 4 || x === 4 ? "T" : z < 2 && x > -4 && "C"),
		...turned([1.5, 2.3, 2.3, 1.5], () => "R", 0, 6), [0, 10, 0, "M"], [1, 10, 0, "G"], [2, 11, 0, "G"], [1, 11, 0, "G"],
	], PART.background),
	/** A letter, sealed. */
	contact: () => [
		...carve(-7, 7, 0, 9, 0, 0, (x, y) => {
			const fold = 8 - Math.round((7 - Math.abs(x)) * .72);
			return Math.abs(x) + Math.abs(y - 4) <= 2 && Math.max(Math.abs(x), Math.abs(y - 4)) < 2 ? "R" : y >= fold ? "P" : "W";
		}),
		...carve(-7, 7, 0, 9, -1, -1, (x, y) => (Math.abs(x) > 5 || y > 7 || y < 2) && "W"),
	],
};
const carved = {};
/** The cubes of a section's object: carved once, since every layout asks for them more than once. Not to be changed. */
export const cellsOf = id => carved[id] ??= THINGS[id]();
/** How tall an object is drawn, as a share of its real height: seen from above everything gets taller, and a ball would look like an egg. */
export const LOW = { tmw: .8 };
/** How far each object is turned, so its solid sides show. */
export const TURNED = { imagonist: -.4, tannico: -.3, fascino: -.42, tmw: -.3, blogo: -.34, spk: -.6, ds: -.78, good: -.4, background: -.5, contact: -.36 };
