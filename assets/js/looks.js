// How app interfaces looked, by the year each look arrived on the iPhone. A job goes only through the looks of its own years.
export const BLUEPRINT = 0, GLOSS = 1, FLAT = 2, BOLD = 3, GLASS = 4;
const ARRIVED = [[GLOSS, 2008], [FLAT, 2013.7], [BOLD, 2017.7], [GLASS, 2025.7]];

const lookOf = year => (ARRIVED.filter(([, arrived]) => arrived <= year).pop() || ARRIVED[0])[0];

/** The looks a job went through, oldest first. */
export function looksBetween(from, to) {
	const looks = [];
	for (let look = lookOf(from); look <= lookOf(to); look++) looks.push(look);
	return looks;
}

export const arrivalYear = look => Math.floor(ARRIVED[look - 1][1]);

/** A letter that looks inflated bursts; a drawn, flat or solid one can only fall. */
export const inflated = look => look === GLOSS || look === GLASS;

/** A glossy or a bold letter is solid and leaves its shadow on the wall behind it; one of glass, or only drawn, leaves it on the floor (shaders.js). */
export const solid = look => look === GLOSS || look === BOLD;

/** The look that has reached x: each one covers the section from the left, up to its edge. */
export const lookAt = (edges, x) => x < edges[3] ? GLASS : x < edges[2] ? BOLD : x < edges[1] ? FLAT : x < edges[0] ? GLOSS : BLUEPRINT;

/** What each look takes from the stylesheet, under the names of shaders.js. */
const COLOURS = {
	[GLOSS]: { Gloss: "--gloss" },
	[FLAT]: { Flat: "--flat", FlatLetters: "--flat-letters" },
	[BOLD]: { Bold: "--bold", BoldLetters: "--bold-letters" },
	[GLASS]: { Sky: "--sky", Glass: "--glass", GlassEnd: "--glass-end" },
};
/** A section's colours, from the stylesheet. One that is missing, or not written as #rrggbb, is an error; those of the looks it never goes through are never drawn, and a pink nobody could miss. */
export function coloursOf(el, looks) {
	const style = getComputedStyle(el);
	return Object.fromEntries(Object.entries(COLOURS).flatMap(([look, names]) => Object.entries(names).map(([name, property]) => {
		if (!looks.includes(+look)) return [name, [1, 0, 1]];
		const hex = style.getPropertyValue(property).trim();
		if (!/^#[\da-f]{6}$/i.test(hex)) throw Error(`#${el.id}: ${property} is "${hex}"`);
		return [name, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)];
	})));
}
