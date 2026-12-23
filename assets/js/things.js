// The objects the team builds, one per section, in a few big cubes: [x, y, z, colour], y up from the floor.
// Colours are letters: Red Yellow Teal Pink Indigo White blacK Blue Orange browN (M) Green Violet-red.
export const COLOURS = "RYTPIWKBOMGV";

/** A drawing, top row first; "." is empty. */
const drawing = (rows, z = 0, up = 0) => rows.flatMap((row, j) => [...row].flatMap((c, i) => c === "." ? [] : [[i - (row.length - 1) / 2, rows.length - 1 - j + up, z, c]]));
const column = (x, from, to, z, c) => Array.from({ length: to - from + 1 }, (_, i) => [x, from + i, z, c]);
const plus = (y, c) => [[0, y, 0, c], [1, y, 0, c], [-1, y, 0, c], [0, y, 1, c], [0, y, -1, c]];
/** The outline of a square of three by three; colour(x, z) dyes each cube. */
const ring = (y, colour) => [-1, 0, 1].flatMap(x => [-1, 0, 1].flatMap(z => x || z ? [[x, y, z, colour(x, z)]] : []));
const disc = (y, radius, colour, hole = 0) => {
	const cells = [];
	for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
		const d = Math.hypot(x, z);
		if (d <= radius && d >= hole) cells.push([x, y, z, colour(x, z)]);
	}
	return cells;
};
const slab = (y, wide, deep, colour) => {
	const cells = [];
	for (let x = -wide; x <= wide; x++) for (let z = -deep; z <= deep; z++) cells.push([x, y, z, colour(x, z)]);
	return cells;
};
const moved = (dx, cells) => cells.map(([x, y, z, c]) => [x + dx, y, z, c]);
/** Leaves out the cubes that have a neighbour on every side: nobody would ever see them. */
const shell = cells => {
	const full = new Set(cells.map(cell => cell.slice(0, 3).join()));
	return cells.filter(([x, y, z]) => ![[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every(([a, b, c]) => full.has([x + a, y + b, z + c].join())));
};
/** A drawing three cubes deep with rounded sides: only the cubes that show from the front and above. White is seeds, and only on the front. */
const loaf = rows => {
	const has = (x, j, z) => {
		const row = rows[j], i = x + (z ? Math.sign(x) : 0);
		return row && Math.abs(i) <= (row.length - 1) / 2 && row[i + (row.length - 1) / 2] !== ".";
	};
	return rows.flatMap((row, j) => [1, 0, -1].flatMap(z => [...row].flatMap((c, i) => {
		const x = i - (row.length - 1) / 2;
		return has(x, j, z) && (z > 0 || !has(x, j - 1, z) || !has(x + 1, j, z) || !has(x - 1, j, z)) ? [[x, rows.length - 1 - j, z, c === "W" && z < 1 ? "O" : c]] : [];
	})));
};

export const THINGS = {
	/** A hamburger. */
	imagonist: () => loaf(["..OOOOO..", ".OWOOOWO.", "OOOOWOOOO", "TTTTTTTTT", "RRRRRRRRR", "MMMMMMMMM", ".OOOOOOO."]),
	/** A bottle and a glass of wine. */
	tannico: () => [
		...moved(-2.4, [...[0, 1, 2, 3, 4].flatMap(y => ring(y, (x, z) => y && y < 4 && z > 0 ? y === 2 && !x ? "R" : "W" : "G")), ...plus(5, "G"), ...column(0, 6, 7, 0, "G"), [0, 8, 0, "R"]]),
		...moved(2, [...plus(0, "W"), ...column(0, 1, 2, 0, "W"), ...ring(3, () => "V"), [0, 3, 0, "V"], ...ring(4, () => "V"), [0, 4, 0, "V"], ...ring(5, () => "W")]),
	],
	/** A television with its test card. */
	fascino: () => [
		...drawing(["..K...K..", "...K.K...", "IIIIIIIII", "IWYBTPRWI", "IWYBTPRYI", "IWYBTPRWI", "IIIIIIIII", ".K.....K."]),
		...drawing(["IIIIIII", "IIIIIII", "IIIIIII"], -1, 2),
	],
	/** A football. */
	tmw: () => drawing(["..WWKWW..", ".WWKKKWW.", "WWWWKWWWW", "KWWWWWWWK", "KKWWKWWKK", "KWWKKKWWK", "WWWWKWWWW", ".WWWWWWW.", "..WKKKW.."]),
	/** A comment. */
	blogo: () => drawing([".PPPPPPP.", "PPPPPPPPP", "PPWWWWWPP", "PPPPPPPPP", "PPWWWPPPP", ".PPPPPPP.", "..PP.....", "..P......"]),
	/** A pear stewed in red wine, with a crown. */
	spk: () => drawing(["..Y.Y.Y..", "..YYYYY..", "...VVV.GG", "...VVVGG.", "..VVVVV..", ".VVVVVVV.", "VVRVVVVVV", "VVRVVVVVV", ".VVVVVVV.", "..VVVVV.."]),
	/** A graduation cap. */
	ds: () => [
		...disc(0, 2.3, () => "B", 1.5), ...disc(1, 2.3, () => "B", 1.5),
		...slab(2, 3, 3, (x, z) => !x && !z || x === z && x > 0 ? "Y" : "K"), ...column(4, 0, 2, 4, "Y").reverse(),
	],
	/** A rocket: yellow and orange flames, two fins, a window, a red nose. */
	good: () => [
		...plus(0, "Y"), ...disc(1, 1.5, () => "O"),
		...[2, 3, 4, 5, 6, 7].flatMap(y => disc(y, 2.3, (x, z) => y === 2 ? "R" : z > 1 && (y === 5 || y === 6) ? "B" : "W", y === 7 ? 0 : 1.5)),
		...disc(8, 1.5, () => "R"), ...plus(9, "R"), [0, 10, 0, "R"],
		...[-1, 1].flatMap(side => [[3, 2], [3, 3], [3, 4], [4, 1], [4, 2], [4, 3]].map(([x, y]) => [side * x, y, 0, "R"])),
	],
	/** Two books and an apple. */
	background: () => shell([
		...slab(0, 4, 2, () => "I"), ...slab(1, 4, 2, x => x === -4 ? "I" : "W"), ...slab(2, 4, 2, () => "I"),
		...slab(3, 3, 2, () => "T"), ...slab(4, 3, 2, x => x === 3 ? "T" : "W"), ...slab(5, 3, 2, () => "T"),
		...plus(6, "R"), ...slab(7, 1, 1, () => "R"), ...slab(8, 1, 1, () => "R"), [0, 9, 0, "M"], [1, 9, 0, "G"],
	]),
	/** An envelope. */
	contact: () => drawing(["WWWWWWWWWWW", "WRWWWWWWWRW", "WWRWWWWWRWW", "WWWRWWWRWWW", "WWWWRWRWWWW", "WWWWWRWWWWW", "WWWWWWWWWWW"]),
};
/** How far each object is turned, so its solid sides show. */
export const TURNED = { imagonist: -.34, tannico: -.42, fascino: -.42, tmw: -.3, blogo: -.4, spk: -.4, ds: -.78, good: -.36, background: -.4, contact: -.34 };
