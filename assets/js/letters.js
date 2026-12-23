// What letters do by themselves: they are blown up and float to their place, wobble, burst, fall, fly back.
import { clamp, ease, euler, mix, random, toward } from "./util.js";
import { inflated, lookAt } from "./looks.js";
import { noise, note } from "./sound.js";
import { inRoom } from "./world.js";

/** The shreds of a burst letter, for the time they fly (t from 0 to 1). */
export const shreds = [];
const GRAVITY = 2300;

/** How far a tilted letter extends from its centre along one axis (0 x, 1 y, 2 z). */
function reach(l, axis) {
	const M = euler(l.rx, l.ry, l.rz);
	return Math.abs(M[0][axis]) * (l.hx * 1.06 + Math.abs(l.shear)) + Math.abs(M[1][axis]) * l.hy * (1 + Math.abs(l.squash)) + Math.abs(M[2][axis]) * l.thick * 1.4;
}
export function strike(s, l, force, quiet) {
	l.squashing -= (quiet ? 2.4 : 5) * force;
	l.shearing += random(-1, 1) * 220 * force;
	l.flash = force;
	note(lookAt(s.edges, l.x), l.midi, quiet ? .55 * force : force, l.x);
}

export function pop(s, l) {
	if (l.st !== "set") return;
	Object.assign(l, { st: "spec", air: true, slot: 1, by: null, k: 0, to: 0 });
	shreds.push({ s, x: l.X, y: l.Y, radius: l.hx, t: 0, tint: l.i % 5 });
	noise("burst", l.x);
}
function knock(s, l, dx) {
	Object.assign(l, {
		st: "fall", air: false, k: 1, to: 1, swelling: 0, slot: 1, rest: 0, landed: false,
		vx: dx * 3 + random(-90, 90), vy: -random(180, 420), vz: random(50, 140), wx: random(2.4, 4.6) * (Math.random() < .5 ? -1 : 1), wz: random(-2.6, 2.6),
	});
	note(lookAt(s.edges, l.x), l.midi - 12, .7, l.x);
}
/** Whatever a hand does to this letter in the look it is wearing; dx is where it was hit from its centre. */
export function hurt(s, l, dx = 0) {
	if (l.st !== "set") return;
	if (s.hero || inflated(lookAt(s.edges, l.x))) pop(s, l);
	else knock(s, l, dx);
}

function moveBalloon(s, l, dt) {
	l.swelling += ((l.to - l.k) * 190 - l.swelling * 11) * dt;
	l.k = clamp(l.k + l.swelling * dt, .02, 1.25);
	if (l.st === "grow") {
		const m = l.by, S = s.unit;
		l.x = m.x + S * .40 + (l.hx - l.pad) * l.k;
		l.z = m.z;
		l.y = s.floor - Math.max((l.hy - l.pad) * l.k, S * .44);
		l.rz = Math.sin(l.age * 9 + l.i) * .05 * (1 - l.k);
		l.age += dt;
	} else if (l.st === "rise") {
		l.t += dt / l.duration;
		// up first, then across: never over the text beside the stage
		const t = Math.min(1, l.t), e = ease((t - .22) / .78);
		l.x = mix(l.start[0], l.X, e) + Math.sin(t * 9 + l.i) * 14 * (1 - t) * t * 2;
		l.y = mix(l.start[1], l.Y, ease(t / .72));
		l.z = mix(l.start[2], 0, e);
		l.rz = Math.sin(t * 8 + l.i) * .16 * (1 - t);
		if (t >= 1) Object.assign(l, { st: "set", x: l.X, y: l.Y, z: 0, rz: 0, slot: 0, squashing: -5 });
	}
}
function moveSolid(s, l, dt) {
	if (l.st === "fly") {
		l.t += dt / l.duration;
		const t = Math.min(1, l.t), e = t * t * (3 - 2 * t), arc = 70 + Math.max(0, l.start[1] - l.Y) * .12;
		l.x = mix(l.start[0], l.X, e);
		l.z = mix(l.start[2], 0, e);
		l.y = mix(l.start[1], l.Y, 1 - (1 - t) ** 2) - arc * 2 * t * (1 - t);
		l.rz = l.start[3] * (1 - t);
		l.ry = Math.PI * 2 * e;
		if (t >= 1) { Object.assign(l, { st: "set", x: l.X, y: l.Y, z: 0, rx: 0, ry: 0, rz: 0, slot: 0 }); strike(s, l, .95); }
	} else if (l.st === "fall") {
		const ground = s.floor - reach(l, 1) + l.pad;
		l.vy += GRAVITY * dt;
		l.x = inRoom(s, l.x + l.vx * dt, l.hx);
		l.y += l.vy * dt;
		// they come to rest at three depths, so they can still be told apart
		l.z = Math.min(l.z + l.vz * dt, 34 + l.i % 3 * s.unit * .55);
		if (l.y > ground) {
			l.y = ground;
			if (l.vy > 240) { l.vy *= -.34; l.squashing -= 2.5; note(lookAt(s.edges, l.x), l.midi - 24, .35, l.x); } else l.vy = 0;
			l.vx *= .6;
			l.wz *= .4;
			l.landed = true;
		}
		if (l.landed) {
			l.rx += ((l.wx < 0 ? -1 : 1) * Math.PI / 2 * .94 - l.rx) * toward(9, dt);
			l.rz *= Math.exp(-dt * 2);
			l.rest += dt;
		} else { l.rx = clamp(l.rx + l.wx * dt, -1.5, 1.5); l.rz += l.wz * dt; }
	}
	// a tilted letter never leans out over the text below
	if (l.st === "fall" || l.by?.st === "lift") {
		l.z = Math.min(l.z, s.unit * 2.3 - reach(l, 2));
		if (l.by) l.y = Math.min(l.y, s.floor - reach(l, 1) + l.pad);
	}
}

export function moveLetter(s, l, dt) {
	if (l.air) moveBalloon(s, l, dt); else moveSolid(s, l, dt);
	l.shearing += (-420 * l.shear - 9 * l.shearing) * dt;
	l.shear = clamp(l.shear + l.shearing * dt, -l.hy * .5, l.hy * .5);
	l.squashing += (-520 * l.squash - 11 * l.squashing) * dt;
	l.squash = clamp(l.squash + l.squashing * dt, -.3, .3);
	l.flash *= Math.exp(-dt * 5);
	l.empty = (l.empty ?? 1) + ((l.slot ? 1 : 0) - (l.empty ?? 1)) * toward(l.slot ? 6 : 20, dt);
}
