// The visitor's hands: touching letters makes them ring, a tap knocks things down, and the form asks for another word.
import { $, calm, clamp, rememberCalm } from "./util.js";
import { isOn, toggle } from "./sound.js";
import { say } from "./say.js";
import { crewOf, hand, hero, release, sections, team } from "./world.js";
import { setWord } from "./stage.js";
import { hurt, pop, strike } from "./letters.js";
import { blast } from "./cubes.js";
import { act } from "./acts.js";
import { topple } from "./crew.js";
import { freeze, thaw } from "./show.js";

/** Whether a point of the section is on its object. */
const onObject = (s, x, y) => s.cubes.some(b => b.st === "set" && b.seen && Math.abs(b.seen[0] - x) < s.cube * 1.4 && Math.abs(b.seen[1] - y) < s.cube * 1.6);
const busy = target => target.closest?.("a, button, input");

/** Whoever of the team is at a point of the section. */
const someone = (s, X, Y) => team.find(m => m.sec === s && Math.abs(m.x - X) < s.unit * .55 && Math.abs(s.floor + m.y - s.unit * .4 - Y) < s.unit * .8);

/** The section at a point of the window, the point in it, and the letter there. */
function under(x, y) {
	const s = sections.find(({ visible, rect }) => visible && y >= rect.top && y <= rect.bottom);
	if (!s) return null;
	const X = x - s.rect.left, Y = y - s.rect.top;
	return { s, X, Y, l: s.letters.find(l => l.st === "set" && Math.abs(X - l.X) < l.hx - l.pad + 2 && Math.abs(Y - l.Y) < l.hy - l.pad + 2) || null };
}

function move(e) {
	const dx = e.clientX - hand.x, dy = e.clientY - hand.y, far = Math.hypot(dx, dy), n = Math.min(24, Math.ceil(far / 14));
	// a quick hand skips letters between two events: look along its way
	if (!calm && !busy(e.target)) for (let i = 1; i <= n; i++) {
		const { s, l } = under(hand.x + dx * i / n, hand.y + dy * i / n) || {};
		if (l && l !== hand.letter) {
			l.shearing += clamp(dx, -40, 40) * 16;
			strike(s, l, clamp(far / 60, .25, 1) * .8, true);
		}
		hand.letter = l;
	}
	Object.assign(hand, { x: e.clientX, y: e.clientY, seen: true });
	// a pointer that comes over the object asks for its act; a finger is there to scroll or to knock it down
	const there = e.pointerType === "mouse" && !busy(e.target) && under(hand.x, hand.y), over = there && onObject(there.s, there.X, there.Y) ? there.s : null;
	if (over && over !== hand.object) act(over);
	hand.object = over;
	if (e.pointerType === "mouse") document.documentElement.classList.toggle("over", !calm && !!there && !!(over || there.l || someone(there.s, there.X, there.Y)));
}

/** Where the pointer went down. */
const pressed = { x: 0, y: 0 };
/** A pointer that moved more than this before it was lifted was not tapping. */
const STILL = 12;
function press({ clientX: x, clientY: y }) {
	Object.assign(pressed, { x, y });
	Object.assign(hand, { x, y, seen: true });
}
/** A click on a drawing, so a finger that starts to scroll knocks nothing down. */
function tap(e) {
	const hit = !calm && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < STILL && under(e.clientX, e.clientY);
	if (!hit) return;
	const { s, l, X, Y } = hit, m = someone(s, X, Y);
	if (onObject(s, X, Y)) blast(s, X, Y);
	else if (s.hero && m?.st === "on") topple(s, X);
	else if (l) hurt(s, l, l.x - X);
	else if (m) m.vy = -s.unit * 6;
}

const PLAINER = { Ł: "L", ł: "l", Đ: "D", đ: "d", ı: "i", Œ: "OE", œ: "oe" };
/** Only what the display face can draw: the letters of western Europe, digits and a little punctuation; other letters lose their accent. */
const clean = text => text.normalize("NFC").replace(/[^\0-ÿ’]/g, c => PLAINER[c] || c.normalize("NFD")).replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9.,'’!?&\- ]/g, "").replace(/'/g, "’").replace(/\s+/g, " ").trim();
function ask(field) {
	hero.built = false;
	if (!calm) {
		for (const l of hero.letters) pop(hero, l);
		// they all come down, and stand together again in another way
		crewOf(hero).forEach(release);
		hero.formation++;
	}
	const word = clean(field.value) || null;
	setWord(word);
	$(".told").textContent = say("word", word || $("h1").textContent.trim());
	field.blur();
}

const buttons = kind => document.querySelectorAll(kind);
/** Every sound button says whether the sound is on, and every motion button what it does. */
export function label() {
	for (const button of buttons(".sound")) {
		// (a team that stands still makes no noise)
		button.disabled = calm;
		button.setAttribute("aria-pressed", isOn());
		button.title = say(isOn() ? "sound_on" : "sound_off");
	}
	for (const button of buttons(".motion")) {
		button.classList.toggle("stopped", calm);
		button.title = say(calm ? "motion_on" : "motion_off");
		button.setAttribute("aria-label", button.title);
	}
}
function changeMotion() {
	if (calm) thaw(); else freeze();
	rememberCalm();
	label();
}

/** The form and the sound answer at once, though a word waits for the show to have started; everything else can only be touched then. */
export function listen(started, signal) {
	started.then(() => {
		addEventListener("pointermove", move, { signal });
		addEventListener("pointerdown", press, { signal });
		// on the drawings themselves: Safari on a phone makes no click of a tap where only the window listens
		for (const { canvas } of sections) canvas.addEventListener("click", tap, { signal });
	});
	const form = $("form"), build = () => started.then(() => ask($("input", form)));
	form.addEventListener("submit", build);
	// asked before there was anybody to listen (src/page.html)
	if (window.asked) build();
	for (const button of buttons(".sound")) button.addEventListener("click", () => { toggle(); label(); });
	for (const button of buttons(".motion")) button.addEventListener("click", () => started.then(changeMotion));
	label();
}
