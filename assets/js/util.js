export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const random = (low, high) => low + Math.random() * (high - low);
/** The share of the way to a target covered in dt, however long the frame: the higher the rate, the snappier. */
export const toward = (rate, dt) => 1 - Math.exp(-dt * rate);
export const $ = (selector, root = document) => root.querySelector(selector);
export const frame = () => new Promise(requestAnimationFrame);
export const nap = ms => new Promise(done => setTimeout(done, ms));
export const idle = () => new Promise(done => window.requestIdleCallback ? requestIdleCallback(done) : setTimeout(done, 60));

/** The visitor asked for less motion, in the settings of the system or with the button of the page: everything stands already in its place. */
const CHOICE = "calm";
function chosen() { try { return sessionStorage.getItem(CHOICE); } catch { return null; } }
export let calm = (chosen() ?? String(matchMedia("(prefers-reduced-motion: reduce)").matches)) === "true";
/** Whoever is calm finds everything already there: use freeze and thaw (show.js), which see to that. */
export function setCalm(now) { calm = now; }
/** What the visitor chose with the button holds for the whole visit, where the browser keeps anything. */
export function rememberCalm() { try { sessionStorage.setItem(CHOICE, calm); } catch { /* then it holds for this page */ } }
export const hasChosen = () => chosen() !== null;
/** Too narrow for an object beside its title: the same condition as in site.css. */
const small = matchMedia("(max-width: 760px), (max-width: 900px) and (orientation: portrait)");
export const narrow = () => small.matches;

/** Wide enough for the first page to have its text on the left and the team on the right; in a window taller than wide the team would be small under a large empty space. The same condition as in site.css. */
const abreast = matchMedia("(min-width: 1000px) and (orientation: landscape), (min-width: 700px) and (max-height: 520px)");
export const twoColumns = () => abreast.matches;
/** Wide enough for the buttons to have a strip of their own beside the text: the same condition as in site.css. */
const broad = matchMedia("(min-width: 1000px), (min-width: 700px) and (max-height: 520px)");
export const wide = () => broad.matches;
/** Wide enough for the end of the page to stand in the middle and to fit in the window, and for a short title to stay on its line: the same width as in site.css. */
export const CENTRED = 600;

/** Rotation matrix (columns) for angles around x, y and z. */
export function euler(rx, ry, rz) {
	const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
	return [[e * c - f * b * d, f * c + e * b * d, -a * d], [-f * a, e * a, b], [e * d + f * b * c, f * d - e * b * c, a * c]];
}

/** A worker thread from functions of this page, so they exist only once. */
export const thread = source => new Worker(URL.createObjectURL(new Blob([source])));
