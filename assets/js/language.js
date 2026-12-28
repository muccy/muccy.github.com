// The other language without leaving the page: its words are taken from its own page, and the team keeps working.
import { $, calm } from "./util.js";
import { learn, say } from "./say.js";
import { hero, world } from "./world.js";
import { inPlace, layout } from "./stage.js";
import { pop } from "./letters.js";
import { resettle } from "./crew.js";
import { label } from "./hands.js";

/** The page being read; an address that differs only in its # is the same page. */
let here = location.pathname;
/** The page of this step of the history: a link to a # moves on without leaving it. */
let step = here;
/** The page whose words are shown, while those of another may be on their way. */
let shown = here;
/** Somebody has followed a link out of the page. */
let leaving = false;
/** What the show has written on an element stays. */
const OURS = new Set(["style", "class", "aria-pressed"]);

function translate(page) {
	const root = document.documentElement;
	root.lang = page.documentElement.lang;
	const theirs = page.querySelectorAll("[data-t]");
	for (const [i, element] of document.querySelectorAll("[data-t]").entries()) {
		const other = theirs[i];
		element.innerHTML = other.innerHTML;
		for (const { name } of [...element.attributes]) if (!OURS.has(name) && !other.hasAttribute(name)) element.removeAttribute(name);
		for (const { name, value } of other.attributes) if (!OURS.has(name)) element.setAttribute(name, value);
	}
}

/** The titles are laid out again; the visitor's word is nobody's translation, and stays. */
function relay() {
	if (!calm && world.word === null) { hero.built = false; for (const l of hero.letters) pop(hero, l); }
	layout();
}
/** Milliseconds: after that the browser goes there by itself, and shows that it is on its way. */
const PATIENCE = 4000;
/** Swaps the words for those at this address; if they cannot be fetched, the browser simply goes there. */
async function read(path) {
	here = path;
	leaving = false;
	try {
		if (world.paused) throw Error("no show to go on with");
		const answer = await fetch(path, { signal: AbortSignal.timeout(PATIENCE) });
		if (!answer.ok) throw Error(answer.status);
		const page = new DOMParser().parseFromString(await answer.text(), "text/html");
		if (here !== path) return false;
		if (world.paused) throw Error("the show has ended meanwhile");
		inPlace(() => { translate(page); learn(); relay(); });
		$(".told").textContent = say("language");
	} catch {
		// (somebody has already gone on to another page)
		if (here !== path) return false;
		// (or is about to leave: Safari and Firefox drop what was being fetched, and that is not a failure)
		if (leaving) { here = shown; return false; }
		location.assign(path);
		return false;
	}
	shown = path;
	label();
	resettle();
	return true;
}

/** A click that opens a link in another tab or window, or saves it. */
const elsewhere = e => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;

export function listenToLanguage() {
	addEventListener("beforeunload", () => { leaving = true; });
	// (Safari on phones and tablets never says "beforeunload")
	document.addEventListener("click", e => {
		const link = e.target.closest("a[href]");
		if (link && !e.defaultPrevented && !elsewhere(e) && link.protocol.startsWith("http") && link.origin + link.pathname !== location.origin + location.pathname) leaving = true;
	});
	for (const link of document.querySelectorAll(".language")) link.addEventListener("click", async e => {
		if (elsewhere(e)) return;
		e.preventDefault();
		const { pathname } = link;
		// a second click before the first has its answer
		if (pathname === here) return;
		if (await read(pathname) && location.pathname !== pathname) { history.pushState(null, "", pathname); step = pathname; }
	});
	addEventListener("popstate", () => {
		const { pathname } = location;
		if (pathname === step) return;
		step = pathname;
		if (pathname !== here) read(pathname);
	});
}
