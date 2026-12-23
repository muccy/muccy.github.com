// Whether this machine keeps up with the show.
import { world } from "./world.js";

/**
 * On a machine that cannot keep up the pictures get coarser, unless that does not help: a browser may be saving power.
 * Where even that is a slide show, usually for want of a graphics card, the plain page is better. Times are milliseconds per picture.
 */
const SLOW = 24, HOPELESS = 110, COARSEST = .5;
const SAMPLE = { pictures: 45, time: 1800, least: 4 };
let sample = [], sum = 0, before = 0, kept = 1, settled = false;

/** Starts again from the full quality: what was slow before may not be any more. */
export function forget() { sample = []; sum = before = 0; settled = false; world.quality = kept = 1; }
/** Takes the time of a picture and sets the quality of the next ones; says whether there is no hope. */
export function govern(ms) {
	sample.push(ms);
	sum += ms;
	if (sample.length < SAMPLE.pictures && (sum < SAMPLE.time || sample.length < SAMPLE.least)) return false;
	// the middle one: a single long wait, for a font or another tab, says nothing about the machine
	const usual = sample.sort((a, b) => a - b)[sample.length >> 1], useless = before && usual > before * .92;
	sample = [];
	sum = before = 0;
	if (useless) { world.quality = kept; settled = true; }
	if (usual > HOPELESS && (settled || world.quality === COARSEST)) return true;
	if (settled || usual < SLOW || world.quality === COARSEST) return false;
	before = usual;
	kept = world.quality;
	world.quality = Math.max(COARSEST, kept * .8);
	return false;
}
