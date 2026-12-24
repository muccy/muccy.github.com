// What cubes do by themselves: they ride on a head, fly to their place, fall, and never lie inside each other.
import { clamp, mix, random, toward } from "./util.js";
import { noise } from "./sound.js";
import { GRAVITY, inRoom } from "./world.js";
import { seat } from "./acts.js";

/** Knocks out the cubes around a point of the canvas; the team puts them back. */
export function blast(s, x, y) {
	noise("crash", x);
	for (const b of s.cubes) if (b.st === "set" && Math.hypot(b.seen[0] - x, b.seen[1] - y) < s.cube * 4.2) {
		const dx = (b.seen[0] - x) * 1.6;
		[b.x, b.y, b.z] = seat(s, b);
		Object.assign(b, {
			st: "fall", by: null, rest: 0, ry: s.yaw,
			vx: dx * 3 + random(-190, 190), vy: -random(160, 620), vz: random(120, 420), wx: random(-9, 9), wz: random(-9, 9),
		});
	}
}

/** Sideways, for each cube below, in halves of a cube. */
const LEAN = .5;
export function moveCube(s, b, dt) {
	const half = s.cube;
	b.flash *= Math.exp(-dt * 7);
	if (b.st === "carried") {
		// the higher in the pile, the later it follows, but a pile never leans more than this
		const m = b.by, i = m.has.indexOf(b), k = toward(34 / (1 + i * .5), dt), lean = half * i * LEAN;
		b.x = clamp(mix(b.x, m.x, k), m.x - lean, m.x + lean);
		b.z = mix(b.z, m.z, k);
		b.y = mix(b.y, s.floor + m.y - s.unit * (1 + m.squash) - half * (.8 + i * 2.04) - Math.abs(Math.sin(m.stride)) * s.unit * .05 * m.run, toward(40, dt));
		b.rx *= 1 - k;
		b.ry *= 1 - k;
		b.rz = mix(b.rz, clamp((m.x - b.x) * .01, -.3, .3), k);
	} else if (b.st === "fly") {
		b.t += dt / b.duration;
		const t = Math.min(1, b.t), e = t * t * (3 - 2 * t), to = seat(s, b);
		b.x = mix(b.start[0], to[0], e);
		b.z = mix(b.start[2], to[2], e);
		b.y = mix(b.start[1], to[1], 1 - (1 - t) ** 2) - s.unit * .5 * 4 * t * (1 - t);
		b.rx = Math.PI * (t - 1);
		b.ry = s.yaw * t;
		if (t >= 1) { Object.assign(b, { st: "set", rx: 0, rz: 0, flash: .9 }); noise("set", b.x); }
	} else if (b.st === "fall") {
		const ground = s.floor - half;
		b.vy += GRAVITY * dt;
		b.y += b.vy * dt;
		b.x = inRoom(s, b.x + b.vx * dt, half * 1.3);
		b.z = Math.min(b.z + b.vz * dt, s.unit * 2.4 - half * 1.3);
		if (b.y > ground) {
			b.y = ground;
			if (b.vy > 200) { noise("fall", b.x, clamp(b.vy / 1400, 0, 1)); b.vy *= -.36; } else b.vy = 0;
			b.vx *= .62;
			b.vz *= .62;
			b.wx *= .5;
			b.wz *= .5;
		}
		if (b.y > ground - 2) {
			// it comes to rest on one of its faces
			const k = toward(14, dt), quarter = Math.PI / 2;
			b.rest += dt;
			b.rx += (Math.round(b.rx / quarter) * quarter - b.rx) * k;
			b.rz += (Math.round(b.rz / quarter) * quarter - b.rz) * k;
		} else { b.rx += b.wx * dt; b.rz += b.wz * dt; }
	}
}

/** Cubes on the floor push each other apart, and out of the lane where the team walks. */
export function pushApart(s) {
	const lying = s.cubes.filter(b => b.st === "fall" && b.rest > 0), gap = s.cube * 2.35, margin = s.cube * 1.3;
	for (const [i, a] of lying.entries()) {
		a.z = Math.max(a.z, Math.min(a.z + 3, s.unit * 1.25));
		for (const b of lying.slice(0, i)) {
			const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 1;
			if (d >= gap) continue;
			const k = (gap - d) * .3 / d, push = (dx || 1) * k;
			a.x = inRoom(s, a.x + push, margin);
			b.x = inRoom(s, b.x - push, margin);
			if (!a.by) a.z += dz * k * .4;
			if (!b.by) b.z -= dz * k * .4;
		}
	}
}
