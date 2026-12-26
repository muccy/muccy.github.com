// What cubes do by themselves: they ride on a head and are put in their place, fall, and never lie inside each other.
import { clamp, ease, mix, random, toward } from "./util.js";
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
		const m = b.by, [dx, dy, dz] = b.hold, i = dy / half / 2, k = toward(34 / (1 + i * .5), dt), lean = half * i * LEAN, x = m.x + dx;
		b.x = clamp(mix(b.x, x, k), x - lean, x + lean);
		b.z = mix(b.z, m.z + dz, k);
		b.y = mix(b.y, s.floor + m.y - s.unit * (1 + m.squash) - half * .8 - dy - Math.abs(Math.sin(m.stride)) * s.unit * .05 * m.run, toward(40, dt));
		b.rx *= 1 - k;
		b.ry = mix(b.ry, s.yaw, k);
		b.rz = mix(b.rz, clamp((x - b.x) * .01, -.3, .3), k);
	} else if (b.st === "place") {
		// held up all the way, and let go only when it is there
		const m = b.by, e = ease((m.t - .35) / .65), to = seat(s, b), [dx, dy, dz] = b.hold;
		b.x = mix(m.x + dx, to[0], e);
		b.y = mix(s.floor + m.y + dy, to[1], e);
		b.z = mix(m.z + dz, to[2], e);
		b.rx *= 1 - e;
		b.rz *= 1 - e;
		b.ry = s.yaw;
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
export function pushApart(s, dt) {
	const lying = s.cubes.filter(b => b.st === "fall" && b.rest > 0), gap = s.cube * 2.35, margin = s.cube * 1.3;
	const share = toward(21, dt);
	for (const [i, a] of lying.entries()) {
		a.z = Math.max(a.z, Math.min(a.z + 180 * dt, s.unit * 1.25));
		for (const b of lying.slice(0, i)) {
			const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 1;
			if (d >= gap) continue;
			const k = (gap - d) * share / d, push = (dx || 1) * k;
			a.x = inRoom(s, a.x + push, margin);
			b.x = inRoom(s, b.x - push, margin);
			if (!a.by) a.z += dz * k * .4;
			if (!b.by) b.z -= dz * k * .4;
		}
	}
}
