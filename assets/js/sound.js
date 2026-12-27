// Sound, off until the visitor asks for it. What the hands do is a real, short noise from where it happens;
// notes are only for letters that are touched, and each look has its own timbre.
import { calm, clamp } from "./util.js";
import { BOLD, BLUEPRINT, FLAT, GLOSS } from "./looks.js";

const VOICES = 26;
const TAKES = { puff: 3, hop: 2, cube: 3, burst: 1 }; // recordings in assets/sounds
let context = null, notes, noises, on = false, sounding = 0;
const tape = new Map(), plucks = new Map(), quietUntil = {};

/** What the page plays for each event: recording, which take, volume, and rate, which also gives the pitch. */
const NOISE = {
	puff: n => ["puff", n, .30, 1], // one breath into a letter
	hop: level => ["hop", level, .30, .92 + level * .07], // a leap, a little higher for each floor
	land: () => ["hop", 1, .26, .8], // a worker who tumbled touches the ground
	set: () => ["cube", Math.random() * 3 | 0, .26, 1.3], // a cube put in its place
	fall: force => ["cube", Math.random() * 3 | 0, .12 + .3 * force, .95], // a cube hits the floor
	crash: () => ["cube", 2, .55, .68], // the pile gives way
	burst: () => ["burst", 0, .60, 1],
};
/** Never two of a kind closer than this, in seconds: many hands at work sound like a few. */
const GAP = { puff: .34, hop: .21, land: .12, set: .17, fall: .075, crash: .3, burst: .09 };

async function record() {
	const all = await Promise.all(Object.entries(TAKES).map(async ([name, takes]) => [name, await Promise.all(Array.from({ length: takes }, async (_, i) => {
		const file = await fetch(`/assets/sounds/${name}-${i + 1}.wav`);
		return context.decodeAudioData(await file.arrayBuffer());
	}))]));
	for (const [name, takes] of all) tape.set(name, takes);
}

/** Two ways to the loudspeaker: notes ring in a room, noises are dry. */
function open() {
	context = new AudioContext();
	const { sampleRate } = context, length = sampleRate * 2.4 | 0, room = context.createBuffer(2, length, sampleRate);
	for (let c = 0; c < 2; c++) {
		const d = room.getChannelData(c);
		let soft = 0;
		for (let i = 0; i < length; i++) { soft += .35 * ((Math.random() * 2 - 1) * (1 - i / length) ** 3.2 - soft); d[i] = soft; }
	}
	const limit = context.createDynamicsCompressor(), echo = context.createConvolver(), wet = context.createGain();
	limit.connect(context.destination);
	echo.buffer = room;
	wet.gain.value = .3;
	notes = context.createGain();
	notes.gain.value = .6;
	notes.connect(limit);
	notes.connect(echo).connect(wet).connect(limit);
	noises = context.createGain();
	noises.gain.value = .8;
	noises.connect(limit);
}

/** Without a loudspeaker, or a way to read the recordings, the page simply stays quieter. */
const mute = () => {};
const awake = now => (now ? context.resume() : context.suspend()).catch(mute);
/** Turns the sound on or off and says which it is now. */
export function toggle() {
	if (!context) open();
	// (what the network did not bring the last time is asked for again)
	if (!on && !tape.size) record().catch(mute);
	on = !on;
	awake(on);
	return on;
}
export const isOn = () => on;
/** Nobody is listening for a while: the sound sleeps, and wakes only if it was on. */
export function hush(quiet) { if (context && on) awake(!quiet); }

function from(x, out) {
	const pan = context.createStereoPanner();
	pan.pan.value = clamp(x / innerWidth * 1.5 - .75, -.8, .8);
	pan.connect(out);
	return pan;
}
function play(buffer, volume, rate, out) {
	const source = context.createBufferSource(), gain = context.createGain();
	source.buffer = buffer;
	source.playbackRate.value = rate;
	gain.gain.value = volume;
	source.connect(gain).connect(out);
	source.start();
}

export function noise(kind, x, detail) {
	if (!on || calm) return;
	const now = context.currentTime;
	if (now < (quietUntil[kind] || 0)) return;
	quietUntil[kind] = now + GAP[kind] * (.75 + Math.random() * .7);
	const [name, take, volume, rate] = NOISE[kind](detail), takes = tape.get(name);
	if (takes) play(takes[take % takes.length], volume * (.8 + Math.random() * .3), rate * (.93 + Math.random() * .14), from(x, noises));
}

const hertz = midi => 440 * 2 ** ((midi - 69) / 12);

/** A plucked string (Karplus and Strong), computed once per pitch. */
function pluck(midi) {
	if (plucks.has(midi)) return plucks.get(midi);
	const { sampleRate } = context, f = hertz(midi), period = sampleRate / f, size = Math.ceil(period - .5), part = size - (period - .5), string = new Float32Array(size), length = sampleRate * 1.9 | 0;
	const buffer = context.createBuffer(1, length, sampleRate), d = buffer.getChannelData(0), loss = Math.exp(-6.2 / (f * 1.8));
	for (let i = 0, soft = 0; i < size; i++) { soft += .4 * ((Math.random() * 2 - 1) - soft); string[i] = soft; }
	let peak = 0;
	for (let i = 0, r = 0, last = 0; i < length; i++) {
		const v = string[r], y = v + (string[(r + 1) % size] - v) * part;
		d[i] = v;
		string[r] = loss * (.5 * y + .5 * last);
		last = y;
		r = (r + 1) % size;
		peak = Math.max(peak, Math.abs(v));
	}
	for (let i = 0; i < length; i++) d[i] *= .85 / peak;
	plucks.set(midi, buffer);
	return buffer;
}
function partial(f, volume, decay, out, type = "sine", bend = 1) {
	const t = context.currentTime, o = context.createOscillator(), g = context.createGain();
	o.type = type;
	o.frequency.setValueAtTime(f * bend, t);
	if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f, t + .06);
	g.gain.setValueAtTime(0, t);
	g.gain.linearRampToValueAtTime(volume, t + .004);
	g.gain.exponentialRampToValueAtTime(1e-4, t + decay);
	o.connect(g).connect(out);
	o.start(t);
	o.stop(t + decay + .02);
}

/** A letter's own note, in the timbre of the look it is wearing. */
export function note(look, midi, volume, x) {
	if (!on || sounding > VOICES) return;
	sounding++;
	setTimeout(() => sounding--, 700);
	const out = from(x, notes), f = hertz(midi), v = volume;
	if (look === BLUEPRINT) { partial(f * 2, .10 * v, .09, out, "triangle"); partial(1900, .05 * v, .03, out, "square"); }
	else if (look === GLOSS) { partial(f, .42 * v, .55, out, "sine", .72); partial(f * 3.93, .12 * v, .16, out); }
	else if (look === FLAT) { partial(f, .22 * v, .34, out, "triangle"); partial(f * 2, .07 * v, .2, out); }
	else if (look === BOLD) play(pluck(midi - 12), .55 * v, 1, out);
	else { partial(f * 2, .20 * v, 2.1, out); partial(f * 5.52, .09 * v, 1.1, out); partial(f * 10.8, .045 * v, .5, out); }
}
