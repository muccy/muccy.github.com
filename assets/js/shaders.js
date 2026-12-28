// The one graphics program of the page. Every object is a rectangle on the screen that finds, pixel by
// pixel, where its own ray meets the shape (ray marching).
//
// Instance attributes, in the order of VERTEX, and the names they have in FRAGMENT:
//   r         the rectangle on the canvas
//   ic place  centre of the object, and its kind
//   m0 m1 m2  Turn, its rotation
//   ig size   half width, half height, half depth, scale (workers: puff, tall, stout, size)
//   iu extra  where the glyph lies in the atlas (workers: open mouth, smile, shade of blue, seated)
//   is state  letters: shear, squash, flash, how far behind it the wall is; cubes: -, ghost, flash, colour; workers: run, squash, eyes up, stride
//   ib more   cubes: half size; workers: arms up (plus twice how open they are and 128 times how far apart the boots are, both in 32 steps), eyes aside, eyelids, 0 plain, 1 glasses, 2 the lead
// Edges holds, for looks 1 to 4 (looks.js), the x up to which each has arrived.
// Lengths are CSS pixels, y down; the light always comes from the upper left, in front.
// In the functions: p a point of the canvas, q one of the shape, n its normal, ro and rd the ray in the shape's own
// space, rw the ray in the room, cov how much of the pixel is covered, k the colour so far.

/** Where shadows fall: on the floor for each pixel of height, on the wall for each pixel in front of it (numbers with a point, as the shader wants them). */
const point = v => v.map(n => n.toFixed(2)).join();
export const LIGHT = { floor: [.30, 1, -.42], wall: [.22, 1.1, -1] };
const FALL = point(LIGHT.floor), THROW = point(LIGHT.wall);
/** What a rectangle can be. HOLLOW: the place of a letter that is not there yet. */
export const KIND = { GROUND: 0, LETTER: 1, WORKER: 2, LETTER_ON_FLOOR: 3, LETTER_ON_WALL: 4, SOFT_SHADOW: 5, HOLLOW: 6, CUBE: 7, OBJECT_ON_FLOOR: 8 };

export const VERTEX = `#version 300 es
layout(location = 0) in vec2 a;
layout(location = 1) in vec4 r;
layout(location = 2) in vec4 ic;
layout(location = 3) in vec4 m0;
layout(location = 4) in vec4 m1;
layout(location = 5) in vec4 m2;
layout(location = 6) in vec4 ig;
layout(location = 7) in vec4 iu;
layout(location = 8) in vec4 is;
layout(location = 9) in vec4 ib;
uniform vec2 Room;
flat out vec4 place, size, extra, state, more;
flat out mat3 Turn;
void main() {
	place = ic;
	size = ig;
	extra = iu;
	state = is;
	more = ib;
	Turn = mat3(m0.xyz, m1.xyz, m2.xyz);
	vec2 p = mix(r.xy, r.zw, a) / Room * 2. - 1.;
	gl_Position = vec4(p.x, -p.y, 0, 1);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
out vec4 o;
/** The room: its size, its floor, the eye, the visitor's hand, how far each look has come, how much light is on, and pixels per CSS pixel. */
uniform vec2 Room, Hand;
uniform float Floor, Dawn, Density;
uniform vec3 Eye;
uniform vec4 Edges;
/** The section: from where to where its title goes, its colours in site.css, and whether its page is the yellow notepad. */
uniform vec2 Title;
uniform vec3 Sky, Glass, GlassEnd, Bold, BoldLetters, Gloss, Flat, FlatLetters;
uniform float Pad; // where one of the notepad's lines is, or 0
/** Its object: where it stands, how it is turned, how big a cell of its grid is, which cells are full. */
uniform vec3 ObjectAt;
uniform mat3 ObjectTurn;
uniform float CellSize;
uniform sampler3D Cells;
/** The section's letters: distance from the outline, and height. */
uniform sampler2D Atlas;
flat in vec4 place, size, extra, state, more;
flat in mat3 Turn;
const int BLUEPRINT = 0, GLOSS = 1, FLAT = 2, BOLD = 3, GLASS = 4;
const int ${Object.entries(KIND).map(([name, value]) => `${name} = ${value}`).join(", ")};
const vec3 INK = vec3(.133, .024, .18), SUN = vec3(-.36, -.83, .43), FALL = vec3(${FALL}), THROW = vec3(${THROW});
int era(float x) {
	return x < Edges.w ? GLASS : x < Edges.z ? BOLD : x < Edges.y ? FLAT : x < Edges.x ? GLOSS : BLUEPRINT;
}
// smoothstep the other way, from 1 down to 0: with its edges in the wrong order smoothstep itself is undefined
float fall(float high, float low, float x) { return 1. - smoothstep(low, high, x); }
vec2 fall(vec2 high, vec2 low, vec2 x) { return 1. - smoothstep(low, high, x); }
float aa(float d) {
	return clamp(.5 - d * Density, 0., 1.);
}
float box(vec2 p, vec2 h, float soft) {
	vec2 d = fall(h + soft, h - soft, abs(p));
	return d.x * d.y;
}

/* ---------- the set: a floor that curves up into a wall, lit from the upper left ---------- */
vec3 studio(vec2 p) {
	float dy = p.y - Eye.y, z = dy > 1. ? Eye.z * (1. - (Floor - Eye.y) / dy) : -1e4, floorness = smoothstep(-700., -120., z);
	float L = max(Room.x, Floor * .9);
	vec2 q = (p - vec2(Room.x * .36, Floor - L * .20)) / L;
	// on an upright window the title is high above the floor: the light reaches up to it
	vec2 up = q * vec2(1, min(1., .6 * Room.x / Floor));
	float pool = exp(-dot(up, up) * 5.);
	vec3 wall = Sky * mix(.93, 1.05, pool), ground = mix(Sky, vec3(1), .34 + .30 * exp(-dot(q, q) * 3.));
	float near = fall(Floor + 260., Floor + 40., p.y);
	ground = mix(mix(Sky, vec3(1), .40), ground, near);
	vec3 k = min(mix(wall, ground, floorness), vec3(1));
	k = mix(Sky, k, Dawn);
	return k + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 200.;
}
vec3 ground(int look, vec2 p) {
	if (look == GLASS) return studio(p);
	if (look == BOLD) return Bold;
	if (look == FLAT) return Flat;
	if (look == GLOSS) {
		if (Pad > .5) { // the yellow notepad
			float q = mod(p.y - Pad + 17., 34.);
			vec3 k = mix(Gloss, vec3(.62, .76, .90), aa(abs(q - 17.) - .7) * .8 * fall(Floor + 110., Floor - 60., p.y)); // no lines behind the text
			// the margin runs just outside the text
			float x = p.x - Title.x + min(14., Title.x * .5), m = min(abs(x), abs(x + 5.));
			return mix(k, vec3(.88, .32, .36), aa(m - .8) * .7);
		}
		float q = mod(p.y, 4.);
		return mix(min(Gloss * 1.05, vec3(1)), Gloss * .95, smoothstep(1.4, 2., q) * (1. - smoothstep(3.4, 4., q))) * mix(1.04, .93, p.y / Room.y);
	}
	vec2 k = abs(fract(p / 24.) - .5) * 24.;
	return mix(vec3(.925, .918, .953), vec3(.72, .69, .82), aa(length(k - 12.) - 1.1) * .9);
}

/* ---------- light ---------- */
/** The light that comes from all around: that of the studio, where there is one. */
vec3 room(int look) { return look == GLASS ? Sky : vec3(.9); }
vec3 lamp() {
	return normalize(vec3((Hand - Room * .5) / Room.x * .7 + vec2(-.42, -.80), .95));
}
/** The studio seen in a shiny surface: a large soft window that follows the hand... */
float window(vec3 r) {
	vec3 l = lamp();
	return .95 * box(mat2(.97, -.24, .24, .97) * (r.xy / (1.05 + r.z) - l.xy / (1. + l.z)), vec2(.17, .10), .025);
}
/** ...and a strip light on the right, for letters and cubes: on the builders it would look like a scratch. */
float strip(vec3 r) {
	return .55 * box(r.xy / (1.05 + r.z) - vec2(.60, .02), vec2(.035, .34), .03);
}
/** Where a ray enters a box around the origin, and where it leaves it: it has missed when the second comes first. */
vec2 through(vec3 from, vec3 way, vec3 reach) {
	vec3 a = (-reach - from) / way, b = (reach - from) / way, low = min(a, b), high = max(a, b);
	return vec2(max(max(low.x, low.y), low.z), min(min(high.x, high.y), high.z));
}
// one shape sampled around a point gives its normal: a loop, because written out it is compiled over and over
vec3 corner(int i) {
	return i == 0 ? vec3(1, -1, -1) : i == 1 ? vec3(-1, -1, 1) : i == 2 ? vec3(-1, 1, -1) : vec3(1);
}

/** Undoes a rotation, and the shortening of what is drawn lower than it is (LOW in things.js): that makes the middle row of the matrix shorter than one. */
mat3 undone(mat3 turn) {
	mat3 back = transpose(turn);
	back[1] /= dot(back[1], back[1]);
	return back;
}

/* ---------- the object's own light: which cells of its grid are full ---------- */
vec3 cellOf(vec3 X) {
	vec3 l = undone(ObjectTurn) * (X - ObjectAt) / CellSize;
	return vec3(l.x, -l.y - .5, l.z);
}
float full(vec3 q) {
	vec3 u = (q + vec3(12.5, .5, 12.5)) / 25.;
	return u == clamp(u, 0., 1.) ? texture(Cells, u).r : 0.;
}
/** How much of the light from the lamp reaches this cell, 0 to 1. */
float lit(vec3 q, vec3 l, float steps) {
	float k = 0.;
	for (float i = 0.; i < steps; i++) {
		vec3 a = q + l * (.35 + i * .72);
		k = max(k, smoothstep(.18, .85, full(a)) * (1. - i / steps * .45));
	}
	return 1. - k;
}
/** The same from a point outside: it starts where the way to the lamp enters the grid, however high the object has jumped. */
float reached(vec3 q, vec3 l) {
	vec3 a = (vec3(-12.5, -.5, -12.5) - q) / l, b = (vec3(12.5, 24.5, 12.5) - q) / l, m = min(a, b);
	q += l * max(0., max(m.x, max(m.y, m.z)));
	float k = 0.;
	for (float i = 0.; i < 26.; i++) k = max(k, smoothstep(.18, .85, full(q + l * (.3 + i * .8))));
	return 1. - k;
}
vec3 toCells(vec3 v) {
	v = normalize(undone(ObjectTurn) * v);
	return vec3(v.x, -v.y, v.z);
}

/* ---------- letters: a distance field extruded and rounded; how much depends on the look ---------- */
float Thick, Round;
vec2 atl(vec2 q) {
	vec2 u = (q + size.xy) / (2. * size.xy), k = clamp(u, 0., 1.);
	vec2 v = texture(Atlas, mix(extra.xy, extra.zw, k)).rg * vec2(size.w, size.w * size.w);
	v.x += length((u - k) * 2. * size.xy);
	return v;
}
vec3 undo(vec3 p) {
	float y = (p.y - size.y) / (1. + state.y) + size.y;
	float k = (size.y - y) / (2. * size.y);
	return vec3(p.x / (1. - state.y * .5) - state.x * k * k, y, p.z);
}
float lmap(vec3 p) {
	p = undo(p);
	vec2 q = vec2(atl(p.xy).x + Round, abs(p.z) - Thick + Round);
	return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - Round;
}
vec3 lnorm(vec3 q) {
	vec3 n = vec3(0);
	for (int i = 0; i < 4; i++) {
		vec3 h = corner(i);
		n += h * lmap(q + h * 1.1);
	}
	return normalize(n);
}
/** The colour of the glass at this x: it changes along the title. */
vec3 tint(float x) {
	return mix(Glass, GlassEnd, smoothstep(0., 1., (x - Title.x) / max(Title.y - Title.x, 1.)));
}

/** The lamps do not reach into the narrow holes of the letters. */
float lamplit(float inside) { return smoothstep(.4, size.z * .2 + 1., inside); }
/** The shiny red plastic of 2008. */
vec3 gel(vec3 n, vec3 rd, vec3 deep, vec3 mid, vec3 bright, float rim, float inside, float upright) {
	float f = max(dot(n, -rd), 0.);
	vec3 q = mix(deep, mid, smoothstep(.12, .75, f));
	q = mix(q, bright, pow(clamp(.62 + .5 * n.y, 0., 1.), 2.4) * smoothstep(.15, .7, f) * .95);
	q = mix(q, deep * .7, rim * .55);
	vec3 r = reflect(rd, n);
	return mix(q, vec3(1., .95, .96), min(1., window(r) + strip(r) * upright) * lamplit(inside));
}
/** What is behind the glass, seen through its colour: the light of the studio falls across the whole title in slanting beams, one broad and one thin, and between them comes the colour of the title's other end. They move a little with the hand. */
vec3 beams(vec2 p, vec3 col, vec3 other, float much) {
	float x = fract((p.x * .62 + p.y * .78 + (Hand.x / Room.x - .5) * 90.) / (size.z * 15. + 70.));
	vec3 k = mix(col, other, .36 * much * smoothstep(.02, .10, x) * fall(.46, .30, x));
	float broad = smoothstep(.50, .53, x) * fall(.76, .73, x), thin = smoothstep(.81, .825, x) * fall(.875, .86, x);
	// (what is light already, like red, coral or orange, would come too close to the paper)
	float light = smoothstep(.16, .34, dot(col, vec3(.21, .72, .07)));
	vec3 lit = mix(min(col * mix(1.2, 1.05, light) + .06, vec3(1)), vec3(1), mix(.36, .12, light));
	return mix(k, lit, max(broad * .85, thin) * much);
}
/** Coloured glass, thick and clear: like a lens it bends what is behind it, each colour a little differently, and gathers the light at its lower edge. */
vec3 glass(vec3 n, vec3 rd, vec2 p, vec3 col, float rim, float inside, float upright) {
	float f = max(dot(n, -rd), 0.);
	vec2 k = -n.xy * size.z * 4.2;
	vec3 other = GlassEnd + Glass - col;
	// small letters have no room for as much, and on the walls it would only show how coarse their field is
	float much = mix(.55, 1., smoothstep(4., 9., size.z)) * smoothstep(.30, .62, f) * smoothstep(.5, size.z * .32, inside);
	vec3 q = vec3(beams(p + k * .88, col, other, much).r, beams(p + k, col, other, much).g, beams(p + k * 1.12, col, other, much).b);
	// seen edge on, one looks through more of it
	vec3 deep = col * col * .70;
	q = mix(deep, q, smoothstep(.08, .50, f));
	// the light that entered from above comes out below
	float gather = pow(clamp(dot(n, normalize(vec3(.30, .86, .42))), 0., 1.), 5.);
	q = mix(q, mix(col, vec3(1), .74), gather * .80);
	q = mix(q, mix(Sky, vec3(1), .7), pow(max(1. - f, 0.), 3.) * .55);
	// the lamps come last: a dark edge over them would leave grey chips
	q = mix(q, deep * .75, rim * .60);
	vec3 r = reflect(rd, n);
	return mix(q, vec3(1), min(1., window(r) + strip(r) * upright) * mix(.45, .94, smoothstep(3.5, 7., size.z)) * lamplit(inside));
}

/** How much of the strip light to keep: on a letter it is as thin as a hair, and goes down a stem or round a bowl; at an inner corner, or where the glass is hollow, it would turn sideways, and look like a crack. */
float upright(vec2 at, float height) {
	const vec2 X = vec2(3, 0), Y = vec2(0, 3);
	float along = atl(at + X + Y).y - atl(at + X - Y).y - atl(at - X + Y).y + atl(at - X - Y).y, across = atl(at + X).y + atl(at - X).y - 2. * height;
	// (small letters do without: their corners are blunt, and it would only waver)
	return smoothstep(7.5, 9.5, size.z) * fall(1., .5, abs(along) * .25 / max(-across, 1e-3));
}
vec4 letter(vec2 p, int look) {
	Thick = look == BLUEPRINT ? size.z * .5 : look == FLAT ? max(size.z * .10, 1.2) : look == BOLD ? size.z * .5 : size.z;
	Round = look == GLOSS || look == GLASS ? Thick * .97 : min(1.2, Thick * .5);
	mat3 I = transpose(Turn);
	vec3 rw = normalize(vec3(p, 0) - Eye), ro = I * (Eye - place.xyz), rd = I * rw;
	vec2 reach = through(ro, rd, vec3(size.xy * (1. + abs(state.y)) + vec2(abs(state.x), 0), Thick + 1.5));
	float a = reach.x, z = reach.y;
	if (a > z) discard;
	float m = 1e5, tm = a;
	for (int i = 0; i < 44; i++) {
		float f = lmap(ro + rd * a);
		if (f < m) { m = f; tm = a; }
		if (f < .12) break;
		a += max(f * .82, .35);
		if (a > z) break;
	}
	float cov = m < .12 ? 1. : clamp(1. - (m - .12) * Density, 0., 1.);
	if (cov <= 0.) discard;
	vec3 q = ro + rd * tm;
	vec3 n = lnorm(q);
	vec3 u = undo(q);
	vec2 v = atl(u.xy);
	// a dark edge, as thin as the letter is small
	float rim = 1. - smoothstep(0., min(2.3, size.z * .22), -v.x);
	if (Round > 2.) {
		vec2 gr = vec2(atl(u.xy + vec2(2.4, 0)).y - atl(u.xy - vec2(2.4, 0)).y, atl(u.xy + vec2(0, 2.4)).y - atl(u.xy - vec2(0, 2.4)).y) / 4.8;
		vec3 nh = normalize(vec3(-gr, (sqrt(2. * max(v.y, 0.)) + .6) * (rd.z < 0. ? 1. : -1.)));
		n = normalize(mix(n, nh, .94));
	}
	// how much it is the face of the letter: the back shows only as a thin edge, and belongs to the sides
	float fz = n.z * rd.z < 0. ? abs(n.z) : 0.;
	n = Turn * n;
	rw = normalize(mix(rw, vec3(0, 0, -1), .85));
	if (dot(n, rw) > 0.) n = normalize(n - 1.02 * dot(n, rw) * rw);
	float edge = look == GLOSS || look == GLASS ? upright(u.xy, v.y) : 0.;
	vec3 k;
	if (look == GLOSS) k = gel(n, rw, vec3(.52, 0., .10), vec3(.93, .02, .16), vec3(1., .42, .36), rim * step(.3, fz), -v.x, edge);
	else if (look == GLASS) k = glass(n, rw, p, tint(p.x), rim, -v.x, edge);
	else if (look == FLAT) k = FlatLetters;
	// (in small letters the sides are lighter: they would fill the holes)
	else if (look == BOLD) k = mix(mix(BoldLetters, Bold, mix(.30, .48, clamp(.5 - n.y * .5, 0., 1.)) + .30 * fall(9., 5., size.z)), BoldLetters, smoothstep(.35, .85, fz));
	else {
		k = fz > .6 ? vec3(1) : vec3(.86, .84, .92);
		k = mix(k, INK, max(aa(abs(v.x) - 1.) * step(.6, fz), aa(abs(abs(u.z) - Thick) - .8) * step(fz, .6)));
	}
	// (a flash on a flat colour looks like a letter that is fading)
	return vec4(mix(k, vec3(1), state.z * (look == GLASS ? .24 : look == GLOSS ? .20 : .10)), 1) * cov;
}

/* ---------- cubes: more.x half size; state.z flash, state.w colour ---------- */
float bmap(vec3 p) {
	float r = more.x * .24;
	vec3 e = abs(p) - more.x + r;
	return length(max(e, 0.)) + min(max(e.x, max(e.y, e.z)), 0.) - r;
}
vec3 bnorm(vec3 q) {
	vec3 n = vec3(0);
	for (int i = 0; i < 4; i++) {
		vec3 h = corner(i);
		n += h * bmap(q + h * .5);
	}
	return normalize(n);
}
/** The colours of the cubes, in the order of COLOURS (things.js). */
const vec3 DYES[14] = vec3[](
	vec3(.93, .20, .17),
	vec3(1., .76, .16),
	vec3(.0, .62, .56),
	vec3(.98, .45, .66),
	vec3(.32, .17, .80),
	vec3(.92, .92, .94),
	vec3(.15, .09, .22),
	vec3(.16, .42, .98),
	vec3(.95, .58, .20),
	vec3(.42, .21, .14),
	vec3(.12, .58, .32),
	vec3(.62, .06, .24),
	vec3(1., .93, .80),
	vec3(.66, .80, .16));
vec4 brick(vec2 p, int look) {
	mat3 I = undone(Turn);
	vec3 rw = normalize(vec3(p, 0) - Eye), ro = I * (Eye - place.xyz), rd = normalize(I * rw);
	vec2 reach = through(ro, rd, vec3(more.x + 1.5));
	float a = reach.x, z = reach.y;
	if (a > z) discard;
	float m = 1e5, tm = a;
	for (int i = 0; i < 32; i++) {
		float f = bmap(ro + rd * a);
		if (f < m) { m = f; tm = a; }
		if (f < .12) break;
		a += max(f * .95, .25);
		if (a > z) break;
	}
	float cov = m < .12 ? 1. : clamp(1. - (m - .12) * Density, 0., 1.);
	if (cov <= 0.) discard;
	vec3 q = ro + rd * tm;
	vec3 n = normalize(transpose(I) * bnorm(q)), col = DYES[int(state.w)], k;
	// in the studio a pure white would burn out, and its sides with it
	if (look == GLASS) col = min(col, vec3(.86));
	if (dot(n, rw) > 0.) n = normalize(n - 1.02 * dot(n, rw) * rw);
	vec3 b3 = smoothstep(vec3(.70), vec3(.93), abs(q) / more.x);
	float ed = min(1., b3.x * b3.y + b3.y * b3.z + b3.z * b3.x);
	if (state.y > .5) { // not built yet: its front, as on a pattern to follow
		vec2 f = abs(q.xy) / more.x;
		float a = q.z > more.x * .9 ? mix(.10, .34, smoothstep(.84, .92, max(f.x, f.y))) * cov : 0.;
		return vec4(INK * a, a);
	}
	if (look == BLUEPRINT) return vec4(mix(INK, vec3(1), smoothstep(.82, .9, max(abs(n.z), max(abs(n.x), abs(n.y))))), 1) * cov;
	if (look == FLAT) return vec4(mix(col * (n.y < -.6 ? 1. : abs(n.z) > .6 ? .92 : .80), vec3(1), state.z * .5), 1) * cov;
	vec3 at = cellOf(Turn * q + place.xyz), up = toCells(n), ln = toCells(SUN);
	float open = 1. - .55 * full(at + up * .62) - .45 * full(at + up * 1.35), sun = lit(at + up * .62, ln, 7.), di = max(dot(n, SUN), 0.);
	if (look == BOLD) k = mix(col * mix(.42, .62, open), col * (n.y < -.6 ? 1.10 : 1.), smoothstep(.35, .6, sun) * smoothstep(.12, .30, di));
	else {
		vec3 air = mix(room(look), vec3(1), .62), bounce = mix(room(look), vec3(1), .25);
		vec3 low = col * mix(air, bounce, clamp(n.y * .5 + .5, 0., 1.)) * (.30 + .38 * max(open, 0.)) + col * col * .10;
		k = low + col * vec3(1., .96, .90) * .66 * sun * smoothstep(-.12, 1., di);
		float fr = pow(max(1. - max(dot(n, -rw), 0.), 0.), 4.);
		k += air * fr * .22 * open;
		// (a corner is smaller than a pixel, and would catch the light in specks; on the edge of a glossy cube the strip light would be a scratch)
		vec3 r = reflect(rw, n);
		k = mix(k, vec3(1), min(1., window(r) + (look == GLASS ? strip(r) : 0.)) * (1. - b3.x * b3.y * b3.z) * (look == GLOSS ? .75 : .30) * max(open, 0.) * mix(.35, 1., sun));
		k += ed * .10 * sun * air;
	}
	return vec4(mix(k, vec3(1), state.z * .5), 1) * cov;
}

/* ---------- workers, in units of their own size, y up from the floor ---------- */
float ell(vec3 p, vec3 r) {
	float a = length(p / r), b = length(p / (r * r));
	return a * (a - 1.) / max(b, 1e-4);
}
float cap(vec3 p, vec3 a, vec3 b, float r) {
	vec3 q = p - a, d = b - a;
	return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r;
}
float melt(float a, float b, float k) {
	float h = max(k - abs(a - b), 0.) / k;
	return min(a, b) - h * h * k * .25;
}
float bob() {
	return abs(sin(state.w)) * .045 * state.x;
}
/** From a point beside the worker to its own proportions, upright and at rest. */
vec3 own(vec3 p) {
	vec3 q = vec3(p.x, -p.y, p.z) / size.w;
	q.y /= (1. + state.y) * size.y;
	q.xz /= (1. - state.y * .5) * size.z;
	q.xz /= 1. + size.x * .36;
	q.y /= 1. + size.x * .06;
	q.y -= bob();
	return q;
}
// (the inside of a mouth is as dark as a boot; the eyes are painted on the body)
const int BODY = 0, BOOT = 1, HELMET = 2, EYE = 3, GLOVE = 4;
int part;
/** The distance of what is worn alone: the body is so close behind it that the nearest of all never tells. */
float worn;
int piece;
/** The distances of a helmet's dome, crest and brim. */
vec3 hatParts(vec3 q) {
	vec3 h = q - vec3(0, .675, -.012);
	h.yz = mat2(.995, -.10, .10, .995) * h.yz;
	vec3 b = h - vec3(0, .006, .055);
	// (beside the edge of something so thin ell() is far too short, and leaves specks in the air: the tube around it is a truer distance)
	float brim = max(ell(b, vec3(.292, .026, .325)), (length(b.xz / vec2(.292, .325)) - 1.) * .292);
	return vec3(max(ell(h, vec3(.262, .195, .262)), -h.y), max(ell(h, vec3(.055, .222, .285)), -h.y), brim);
}
float belly(vec3 q) { return ell(q - vec3(0, .36, 0), vec3(.265, .27, .245)); }
float wmap(vec3 p) {
	vec3 q = own(p);
	float ph = state.w, am = mod(more.x, 2.), side = q.x < 0. ? -1. : 1., b;
	vec3 k = vec3(abs(q.x), q.yz);
	part = BODY;
	b = melt(belly(q), ell(q - vec3(0, .54, -.005), vec3(.235, .25, .225)), .12);
	vec3 ha = mix(vec3(.335, .255 + .04 * sin(ph) * side * state.x, .09 + .12 * sin(ph) * side * state.x), mix(vec3(.30, .96, .04), vec3(.43, .86, .06), mod(floor(more.x / 2.), 64.) / 32.), am);
	float apart = mix(.12, .165, floor(more.x / 128.) / 32.); // on somebody's shoulders, a boot on each
	ha = mix(ha, vec3(.27, .13, .20), extra.w * (1. - am));
	b = melt(b, cap(k, vec3(.205, .415, .0), ha, .042), .04);
	float gl = length(k - ha) - .070;
	if (gl < b) { b = gl; part = GLOVE; }
	// both boots, wherever the point is: at a wide stride the one of the other side can be nearer
	float f = 1e6;
	for (float foot = -1.; foot < 2.; foot += 2.) {
		float turn = ph + (foot > 0. ? 0. : 3.14159);
		vec3 fo = vec3(apart * foot, .062 + max(0., -cos(turn)) * .08 * state.x - bob(), .05 + sin(turn) * state.x * .14);
		f = min(f, ell(q - mix(fo, vec3(.13 * foot, .03 + .05 * sin(ph + foot), .30), extra.w), vec3(.105, .068, .15)));
	}
	if (f < b) { b = f; part = BOOT; }
	vec3 h = hatParts(q);
	float hat = min(h.x, min(h.y, h.z));
	float scale = size.w * (1. - abs(state.y) * .5) * .92;
	worn = min(hat, min(gl, f)) * scale;
	piece = hat < min(gl, f) ? HELMET : gl < f ? GLOVE : BOOT;
	if (hat < b) { b = hat; part = HELMET; }
	if (extra.x > .01) {
		float mo = ell(q - vec3(0, .385, .232), vec3(.054, .058, .07) * extra.x);
		if (mo < b) { b = mo; part = BOOT; }
	}
	return b * scale;
}
/** Which way the distance grows, and how fast. */
vec3 wslope(vec3 q) {
	vec3 n = vec3(0);
	for (int i = 0; i < 5; i++) {
		vec3 h = i == 4 ? vec3(0) : corner(i);
		n += h * wmap(q + h * .5);
	}
	return n;
}
vec3 wnorm(vec3 q) { return normalize(wslope(q)); }
/** Which way the helmet faces there, as if it had no crest: a crease thinner than a pixel would catch the light in specks. */
vec3 dome(vec3 q2) { return Turn * normalize((q2 - vec3(0, .675, -.012)) / vec3(.069, -.038, .069)); }
/** The colour of a worker at a point of it, of the part that is there or of another that begins right beside it. */
vec3 paintOf(vec3 q, vec3 rw, int look, int beside) {
	vec3 n = wnorm(q);
	int pt = beside < 0 ? part : beside;
	vec3 q2 = own(q), nw = Turn * n;
	float px = 1.2 / (size.w * Density);
	bool glasses = more.w > .5 && more.w < 1.5;
	vec3 skin = mix(vec3(.15, .31, .90), extra.z > 0. ? vec3(.13, .45, .93) : vec3(.29, .24, .84), abs(extra.z)),
		 hatc = more.w > 1.5 ? vec3(1., .74, .10) : vec3(.98, .98, 1.);
	vec3 col = pt == BOOT ? INK : pt == BODY ? skin : pt == HELMET ? hatc : vec3(.98, .98, 1.);
	float glow = 0.;
	if (pt == BODY && q2.z > 0.) { // the eyes are painted on: the white, the pupil with its glint, and the lid, a line that comes down
		float sd = q2.x < 0. ? -1. : 1.;
		vec2 k = q2.xy - vec2(.100 * sd, .530), pu = k - vec2(more.y * .030 - .008 * sd, state.z * .028);
		// cheeks push the lower edge up in a smile; a closed lid comes down to it, straighter than an open one: an arch over half an eye is a raised eyebrow
		// (behind glasses they meet in the middle of the lens: lower down the frame would hide it)
		float cheek = mix(-.13, -.062, extra.y) + (glasses ? .042 * more.z : 0.), low = cheek - k.x * k.x * 3.;
		float lid = mix(.12, max(cheek, -.088) + .004, more.z) - k.x * k.x * mix(4., 6.7, fall(.5, .16, more.z));
		float white = (length(k / vec2(.076, .094)) - 1.) * .082, open = max(white, max(k.y - lid, low - k.y));
		col = mix(col, vec3(.98, .98, 1.), fall(px, -px, open));
		if (open < 0.) pt = EYE;
		col = mix(col, INK, fall(px, -px, max(open, length(pu * vec2(1., .88)) - .047)));
		glow = fall(px, -px, max(open, length(pu - vec2(-.016, .021)) - .016));
		float lash = max(abs(k.y - lid) - .010, abs(k.x) - .074);
		if (more.z > .12 && lid < .09) col = mix(col, INK, fall(px, -px, lash) * .9);
	}
	if (pt == BODY && q2.z > 0. && extra.x < .01) {
		vec2 k = q2.xy - vec2(0, .395);
		float r = mix(.10, .062, extra.y), sm = abs(length(k - vec2(0, r * .8)) - r) - .0085;
		if (k.y < r * .8 - r * mix(.86, .45, extra.y)) col = mix(col, INK, fall(px, -px, sm) * .9);
	}
	if (glasses && q2.z > .05 && pt != GLOVE && pt != HELMET) {
		vec2 k = vec2(abs(q2.x), q2.y) - vec2(.104, .530);
		float ring = min(abs(length(k) - .094) - .010, max(abs(k.y - .02) - .009, k.x + .09));
		col = mix(col, INK, fall(px, -px, ring));
		glow *= 1. - fall(px, -px, ring);
	}
	float f = max(dot(nw, -rw), 0.), di = dot(nw, SUN) * .5 + .5;
	if (look == BLUEPRINT) return mix(INK, pt == BOOT || col == INK ? INK : pt == EYE ? col : vec3(1), smoothstep(.22, .34, f));
	// without shading a white glove would melt into a white helmet
	vec3 hat = hatParts(q2);
	// a helmet is told by its crest and its brim, one flat tone each, wherever the sun is
	if (pt == HELMET && (look == FLAT || look == BOLD)) {
		float brim = fall(px, -px, hat.z - min(hat.x, hat.y)), crest = fall(px, -px, hat.y - hat.x);
		return col * mix(vec3(1), more.w > 1.5 ? vec3(.93, .74, .50) : vec3(.76, .80, .92), max(brim, crest * .55));
	}
	if (look == FLAT) return col * (pt == GLOVE ? vec3(.84, .85, .95) : vec3(1));
	if (look == BOLD) return mix(col * vec3(.42, .42, .62), col, smoothstep(.50, .54, di));
	// soft vinyl: the shade is a deeper blue, not a grey one, and the floor sends its colour back up
	// (on the blue it is the helmet that takes the light away, from whatever is near it: a height alone would cut a raised arm in two, and so would the distance from a brim so thin)
	float near = pt == BODY ? max(0., hat.x) : abs(q2.y - .655) + smoothstep(.66 - px, .66 + px, q2.y);
	float under = pt == BOOT || pt == GLOVE ? 1. : mix(.45, 1., smoothstep(.0, .13, near)), low = mix(.55, 1., smoothstep(.0, .30, q2.y));
	vec3 air = mix(room(look), vec3(1), .70), shade = pt == BODY ? col * col * vec3(.50, .55, .62) + col * .10 : col * .50 * air;
	vec3 k = mix(shade, col * vec3(1.08, 1.05, 1.), smoothstep(.18, .95, di) * under) * mix(.8, 1., low);
	k += room(look) * max(nw.y, 0.) * .20 * (col == INK ? .25 : 1.);
	float fr = pow(max(1. - f, 0.), 3.);
	// (no light from behind where the belly meets the boots: a pale thread would part them)
	k += air * fr * (pt == BODY ? .42 * smoothstep(.12, .24, q2.y) : pt == BOOT ? .05 : .18);
	if (pt == BODY) k += vec3(.10, .14, .10) * smoothstep(.72, 1., di) * under;
	// (the window shines on the belly only: on a forehead, cut by the helmet, it is a scratch, and on an arm a speck; the glint of an eye is painted, and a second one would veil the pupil)
	k = mix(k, vec3(1), window(reflect(rw, pt == HELMET ? dome(q2) : nw)) * (pt == EYE || pt == BOOT ? 0. : pt == HELMET ? .75 : .14 * fall(.50, .40, q2.y) * fall(.03, .0, belly(q2))) * under);
	// so small and dark a thing would show the window as a speck: a soft light is enough to polish it
	if (pt == BOOT) k += vec3(.30, .28, .38) * smoothstep(.90, 1., dot(nw, normalize(lamp() - rw))) * smoothstep(.02, .05, belly(q2)); // (where it meets the belly it has no clear side to shine on)
	k = mix(k, vec3(1), glow);
	return k;
}
vec4 worker(vec2 p, int look) {
	mat3 I = transpose(Turn);
	vec3 rw = normalize(vec3(p, 0) - Eye), ro = I * (Eye - place.xyz), rd = I * rw;
	float a = length(Eye - place.xyz) - size.w * 1.5, z = a + size.w * 3., m = 1e5, tm = a, last = 1e5, near = 1e5, tn = a, was = a, edging = 1e5, te = a;
	int beside = -1, edgy = -1;
	for (int i = 0; i < 44; i++) {
		float f = wmap(ro + rd * a);
		if (f < m) { m = f; tm = a; }
		// past the edge of a hat or a hand, on the way to what is behind it
		if (f > last && last < near) { near = last; tn = was; }
		last = f; was = a;
		if (worn < edging) { edging = worn; te = a; edgy = piece; }
		if (f < .1) break;
		a += max(f * .9, .4 / Density);
		if (a > z) break;
	}
	float cov = m < .1 ? 1. : clamp(1. - (m - .1) * Density, 0., 1.);
	if (cov <= 0.) discard;
	// (beside something as thin as a brim the distance grows slowly, and the outline would be a halo)
	if (m >= .1) cov = clamp(1. - (m - .1) / clamp(length(wslope(ro + rd * tm)) * .5, .3, 1.) * Density, 0., 1.);
	vec3 k = paintOf(ro + rd * tm, rw, look, -1);
	// that edge is as smooth as the outline
	if (part == BODY && edging < near) { near = edging; tn = te; beside = edgy; }
	float edge = clamp(1. - (near - .1) * Density, 0., 1.);
	if (m < .1 && edge > 0.) k = mix(k, paintOf(ro + rd * tn, rw, look, beside), edge);
	return vec4(k, 1) * cov;
}

/* ---------- shadows ---------- */
/** The shadow of each look: its colour, and how dark it is. */
vec4 shade(int look, float k) {
	vec4 q = vec4(Sky * Sky * vec3(.42, .36, .55), .52);
	if (look == BLUEPRINT) q = vec4(INK, .13);
	else if (look == GLOSS) q = vec4(.30, .10, .36, .42);
	else if (look == FLAT) q = vec4(Flat * Flat * vec3(.70, .30, .90), .28);
	else if (look == BOLD) q = vec4(Bold * vec3(.62, .50, .62), .72);
	float a = q.a * clamp(k, 0., 1.);
	return vec4(q.rgb * a, a);
}
/** Where the ray through this pixel meets the floor. */
vec3 onFloor(vec2 p) {
	vec3 r = vec3(p, 0) - Eye;
	if (r.y < 1.) discard;
	return Eye + r * ((Floor - Eye.y) / r.y);
}
vec4 shadowOf(vec2 p, int look, bool wall) {
	vec3 X, Ld;
	if (wall) {
		vec3 rw = vec3(p, 0) - Eye;
		X = Eye + rw * ((-state.w - Eye.z) / rw.z);
		Ld = THROW;
	} else {
		X = onFloor(p);
		if (X.z < -560.) discard;
		Ld = FALL;
	}
	vec3 n = Turn[2];
	float dn = dot(n, Ld);
	if (abs(dn) < .06) discard;
	float k = dot(n, X - place.xyz) / dn;
	vec3 q = transpose(Turn) * (X - Ld * k - place.xyz);
	if (k < -size.z) discard;
	vec2 u = undo(q).xy;
	float d = atl(u).x;
	float so = wall ? state.w * .37 : 4. + k * (look == GLASS ? .15 : .045);
	if (look == FLAT) so = 1.;
	// a letter in its place has one shadow: on the floor if it is glass, on the wall if it is solid, none in the flat years. Away from the wall it is the floor's
	float away = smoothstep(6., 40., place.z);
	float here = wall ? (look == GLOSS || look == BOLD ? 1. - away : 0.) : look == GLASS || look == BLUEPRINT ? 1. : away;
	float strong = wall ? .95 : exp(-max(k - 6., 0.) * (look == GLASS ? .016 : .010));
	float a = here * strong * fall(so, -so * .7, d);
	if (look != GLASS) return shade(look, a);
	// light that has gone through coloured glass leaves its colour on the floor
	vec3 col = mix(tint(place.x), vec3(1), .10);
	a *= .62;
	return vec4(col * a, a);
}
void main() {
	vec2 p = vec2(gl_FragCoord.x, Room.y * Density - gl_FragCoord.y) / Density;
	int look = era(p.x), kind = int(place.w + .5);
	if (kind == GROUND) o = vec4(ground(look, p), 1);
	else if (kind == LETTER) o = letter(p, look);
	else if (kind == WORKER) o = worker(p, look);
	else if (kind == LETTER_ON_FLOOR) o = shadowOf(p, look, false);
	else if (kind == LETTER_ON_WALL) o = shadowOf(p, look, true);
	else if (kind == CUBE) o = brick(p, look);
	else if (kind == OBJECT_ON_FLOOR) {
		vec3 q = cellOf(onFloor(p));
		float sun = 1. - reached(q, toCells(-normalize(FALL))), near = full(q + vec3(0, .45, 0));
		if (look == BOLD || look == FLAT) sun = smoothstep(.3, .42, sun);
		o = shade(look, max(sun * (look == GLASS || look == GLOSS ? .85 : 1.), near));
	} else if (kind == SOFT_SHADOW) {
		vec3 X = onFloor(p);
		float d = length((X.xz - place.xz) / vec2(size.w * .36, size.w * .34)), u = 1. + max(Floor - place.y, 0.) * .012;
		o = shade(look, (1. - smoothstep(look == FLAT ? .95 : .30, u, d)) / (u * u) * 1.15); // (the higher, the fainter: a few that leap together would add up to a stain)
	} else { // a letter's empty place
		float d = atl(p - place.xy).x;
		vec4 f = vec4(1) * aa(d) * (look == BLUEPRINT ? .92 : .42);
		float l = aa(abs(d) - .85);
		o = mix(f, vec4(INK, 1), l) * state.z;
	}
}`;
