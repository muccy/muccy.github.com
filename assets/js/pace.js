// Whether this machine keeps up with the show.
import { world } from "./world.js";

/**
 * On a machine that cannot keep up the pictures get coarser, unless that does not help: a browser may be saving power.
 * As soon as it keeps up they get finer again, a step at a time, until a step proves too much; then it is tried again, less and less often: it may have been busy only for a while.
 * Where even that is a slide show, usually for want of a graphics card, the plain page is better. Times are milliseconds per picture.
 */
const SLOW = 24, HOPELESS = 75, COARSEST = .5, STEP = .8;
/** Samples from one attempt to go back to a finer quality to the next: twice as many each time. */
const PAUSE = 8;
const SAMPLE = { pictures: 45, time: 1800, least: 4 };
/** finest: samples to wait before the next attempt at a finer quality, after one that failed; doomed: hopeless samples in a row. */
let sample = [], sum = 0, before = 0, tries = 0, kept = 1, pace = 0, home = null, settled = false, finer = false, finest = 0, patience = PAUSE, doomed = 0;

/** Starts again from the full quality: what was slow before may not be any more. */
export function forget() { sample = []; sum = before = doomed = 0; settled = finer = false; finest = 0; patience = PAUSE; home = null; world.quality = kept = 1; }
/** Takes the time of a picture and sets the quality of the next ones; says whether there is no hope. */
export function govern(ms) {
	sample.push(ms);
	sum += ms;
	if (sample.length < SAMPLE.pictures && (sum < SAMPLE.time || sample.length < SAMPLE.least)) return false;
	// the middle one: a single long wait, for a font or another tab, says nothing about the machine
	const usual = sample.sort((a, b) => a - b)[sample.length >> 1], useless = before && usual > before * .92;
	sample = [];
	sum = 0;
	if (finer) {
		finer = false;
		// one step too many: this is as fine as it gets here, and it may still have to get coarser
		if (usual >= SLOW) { world.quality = kept; finest = patience; patience *= 2; return false; }
	}
	// much slower than when coarser pictures did not help: now they may, for as long as that lasts
	if (settled && usual > pace * 1.3) { settled = false; home ??= { quality: world.quality, pace, wait: PAUSE, left: 0, back: 0 }; }
	if (home && goHome(usual)) return false;
	// fast at last: it was busy, and finer pictures may do again
	if (settled && !home && usual < SLOW && world.quality < 1) settled = false;
	// screens show pictures at even beats: one step may change nothing to be seen, and the next one make it
	if (useless && tries < 2 && world.quality > COARSEST) { coarser(); return false; }
	before = 0;
	if (useless) { world.quality = kept; pace = usual; settled = true; }
	// (twice in a row: whatever stalls the machine for a moment may be over at once)
	if (usual > HOPELESS && (settled || world.quality === COARSEST)) return ++doomed > 1 || usual > 3 * HOPELESS;
	doomed = 0;
	if (settled) return false;
	if (usual < SLOW && world.quality < 1 && finest-- <= 0) { finer = true; kept = world.quality; world.quality = Math.min(1, kept / STEP); return false; }
	if (usual < SLOW || world.quality === COARSEST) return false;
	before = usual;
	kept = world.quality;
	tries = 0;
	coarser();
	return false;
}

/** Tries the quality it had before the machine slowed down, as soon as that may be over, and then less and less often. Says whether the next sample is part of it. */
function goHome(usual) {
	const slow = usual > home.pace * 1.15;
	if (home.back) {
		before = 0;
		settled = true;
		if (slow) { world.quality = home.back; home.back = 0; home.left = home.wait *= 2; }
		else home = null;
		return true;
	}
	if (slow || home.left-- > 0 || world.quality >= home.quality) return false;
	home.back = world.quality;
	world.quality = home.quality;
	before = 0;
	return true;
}

function coarser() { tries++; world.quality = Math.max(COARSEST, world.quality * STEP); }
