// The graphics card: one hidden WebGL2 canvas for the whole page, from which each section copies its picture.
import { nap, thread } from "./util.js";
import { FRAGMENT, VERTEX } from "./shaders.js";
import { GRID } from "./things.js";

const STRIDE = 36, MOST = 1200;
const ATTRIBUTES = { antialias: false, alpha: false, depth: false, preserveDrawingBuffer: true };
/** What they mean is in shaders.js. */
const UNIFORMS = [
	"Room", "Floor", "Eye", "Hand", "Edges", "Dawn", "Density", "Title", "Sky", "Glass", "GlassEnd", "Bold", "BoldLetters", "Gloss", "Flat", "FlatLetters", "Pad",
	"ObjectAt", "ObjectTurn", "CellSize", "Cells", "Atlas",
];
export const canvas = document.createElement("canvas");
/** None on a page that has already decided to be plain (src/page.html). */
export const gl = document.documentElement.classList.contains("js") ? canvas.getContext("webgl2", ATTRIBUTES) : null;
const ZERO = [0, 0, 0, 0];
export const UPRIGHT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

const instances = new Float32Array(STRIDE * MOST);
let count = 0, uniforms, blank, nothing;

/** Program, buffers and blending on any context: the page's and the rehearsal's have to be the same for the browser to reuse the work. */
function rig(gl, stride, bytes, vertex, fragment) {
	const program = gl.createProgram();
	const parts = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
		const shader = gl.createShader(type);
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		return shader;
	});
	gl.linkProgram(program);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
	for (let i = 0; i < stride / 4; i++) {
		gl.enableVertexAttribArray(i + 1);
		gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, stride * 4, i * 16);
		gl.vertexAttribDivisor(i + 1, 1);
	}
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	return { program, log: () => [gl.getProgramInfoLog(program), ...parts.map(part => gl.getShaderInfoLog(part))].join("\n") };
}

/**
 * On a first visit the graphics card needs seconds to prepare, and whoever asks it anything meanwhile stands still.
 * So a worker asks: it draws once off screen, and the page finds the work done. Where workers cannot draw, the page waits as usual.
 */
export const rehearse = () => new Promise(done => {
	const worker = thread(`const rig = ${rig};
		onmessage = ({ data: [attributes, ...rest] }) => {
			const gl = new OffscreenCanvas(64, 64).getContext("webgl2", attributes);
			if (gl) {
				gl.useProgram(rig(gl, ...rest).program);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
				gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
			}
			postMessage(0);
		}`);
	worker.onmessage = worker.onerror = () => { worker.terminate(); done(); };
	worker.postMessage([ATTRIBUTES, STRIDE, instances.byteLength, VERTEX, FRAGMENT]);
});

/** Prepares the page's own context; again after the browser has taken it away. */
export async function boot() {
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const { program, log } = rig(gl, STRIDE, instances.byteLength, VERTEX, FRAGMENT);
	while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await nap(8);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(log());
	gl.useProgram(program);
	blank = texture(1, 1, new Float32Array([99, 0]));
	nothing = grid(new Uint8Array(GRID ** 3));
	uniforms = Object.fromEntries(UNIFORMS.map(name => [name, gl.getUniformLocation(program, name)]));
	gl.uniform1i(uniforms.Cells, 1);
}

/** Resolves when everything asked so far has really been drawn. */
export async function drawn() {
	const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	gl.flush();
	while (!gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) await nap(8);
	gl.deleteSync(fence);
}

export function texture(width, height, data) {
	const t = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, width, height, 0, gl.RG, gl.FLOAT, data);
	for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
	for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
	return t;
}

/** Writes a part of a texture made here. */
export function stamp(t, x, y, width, height, data) {
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RG, gl.FLOAT, data);
}

/** Which cells of an object's grid are full (0 or 255), blurred by the card between one cell and the next: all its shadows come from here. */
export function grid(cells, old = null) {
	const t = old || gl.createTexture();
	gl.activeTexture(gl.TEXTURE1);
	gl.bindTexture(gl.TEXTURE_3D, t);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	if (old) gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, GRID, GRID, GRID, gl.RED, gl.UNSIGNED_BYTE, cells);
	else {
		gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, GRID, GRID, GRID, 0, gl.RED, gl.UNSIGNED_BYTE, cells);
		for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, side, gl.LINEAR);
		for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
	}
	gl.activeTexture(gl.TEXTURE0);
	return t;
}

/** Starts a new picture, at least this large. */
export function begin(width, height) {
	if (canvas.width < width || canvas.height < height) {
		canvas.width = Math.max(canvas.width, width);
		canvas.height = Math.max(canvas.height, Math.ceil(height / 512) * 512);
	}
	count = 0;
}

/** Adds one object; the numbers are described in shaders.js. */
export function put(box, centre, matrix, half = ZERO, atlas = ZERO, state = ZERO, w = ZERO) {
	if (count === MOST) throw Error(`more than ${MOST} objects in a section`);
	// straight into the array: hundreds of these in every picture, and one list more for each would be so much to sweep up
	const at = STRIDE * count++;
	instances.set(box, at);
	instances.set(centre, at + 4);
	for (let i = 0; i < 3; i++) instances.set(matrix[i], at + 8 + i * 4);
	instances.set(half, at + 20);
	instances.set(atlas, at + 24);
	instances.set(state, at + 28);
	instances.set(w, at + 32);
}

/** Draws what has been put, only from pixel row "from" to "to"; the picture ends up in the bottom left corner of the canvas. */
export function finish(width, height, [from, to], letters, cells, values) {
	gl.viewport(0, 0, width, height);
	gl.enable(gl.SCISSOR_TEST);
	gl.scissor(0, height - to, width, to - from);
	gl.activeTexture(gl.TEXTURE1);
	gl.bindTexture(gl.TEXTURE_3D, cells || nothing);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, letters || blank);
	gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances, 0, STRIDE * count);
	for (const [name, value] of Object.entries(values)) {
		if (value.length === 9) gl.uniformMatrix3fv(uniforms[name], false, value);
		else if (Array.isArray(value)) gl[`uniform${value.length}f`](uniforms[name], ...value);
		else gl.uniform1f(uniforms[name], value);
	}
	gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	gl.disable(gl.SCISSOR_TEST);
}
