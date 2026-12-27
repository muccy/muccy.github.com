// What the tests of tools/smoke.js share: the windows they look through, and what they do with a page.
const assert = require("node:assert/strict"), path = require("node:path");
const { running } = require("../browser.js");

const DESKTOP = { width: 1440, height: 900 }, TABLET = { width: 700, height: 900 }, PHONE = { width: 390, height: 844 }, SMALL = { width: 320, height: 568 }, LARGE = { width: 1728, height: 1117 };
const { SHOTS } = process.env;
/** For the tests that keep no picture and measure none. */
const COARSE = .25;

/** The hands of a test, for a browser that has the site at this origin. */
function hands(browser, origin) {
	/** A page that fails the run on any error or any request to somewhere else. */
	async function visit(address, options = {}, prepare = async () => {}, waitUntil = "load") {
		const context = await browser.newContext({ viewport: DESKTOP, ...options }), page = await context.newPage(), wrong = [];
		// without a graphics card a single picture can take a while
		context.setDefaultTimeout(180000);
		page.on("pageerror", error => wrong.push(error.message));
		context.on("request", request => { if (!/^(blob|data):/.test(request.url()) && !request.url().startsWith(origin)) wrong.push(`asks ${request.url()}`); });
		context.on("response", response => { if (response.status() >= 400) wrong.push(`${response.status()} ${response.url()}`); });
		await prepare(page);
		await page.goto(origin + address, { waitUntil });
		return { page, wrong, close: () => context.close() };
	}
	const shot = async (page, name) => {
		if (!SHOTS) return;
		// what the stylesheet fades in is there
		await page.waitForTimeout(350);
		await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
	};
	const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth
		&& [...document.querySelectorAll("main :is(p, li, dt, dd, a, small, .nb, nav, .name), html:not(.js) :is(h1, h2) span")].every(el => el.getBoundingClientRect().right <= innerWidth + 1));
	const heading = (page, selector) => page.locator(selector).evaluate(el => el.innerText.replace(/\s+/g, " ").trim());

	/** Stops the clock and plays this many seconds at once; says what is still missing in the section in view. */
	const play = (page, seconds) => page.evaluate(async seconds => {
		const { world, missing } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), { paint } = await import("/assets/js/paint.js");
		world.paused = true;
		for (let i = 0; i < seconds * 60; i++) step(1 / 60);
		paint();
		return { section: world.active.id, missing: missing(world.active), shown: world.active.shown, looks: world.active.looks.length };
	}, seconds);
	const goTo = (page, id) => page.evaluate(id => {
		const section = document.getElementById(id), title = section.querySelector("h1, h2");
		scrollTo(0, section.offsetTop + title.offsetTop + title.offsetHeight / 2 - innerHeight * .42);
	}, id);
	/** Letters are cut by a worker: wait for them before looking. */
	const sharp = (page, id) => page.evaluate(async id => {
		const { sections } = await import("/assets/js/world.js"), { cut } = await import("/assets/js/glyphs.js"), s = sections.find(s => s.id === id);
		while (!s.atlas || s.cutting) { cut(s); await new Promise(done => setTimeout(done, 30)); }
	}, id);

	async function show(name, address, viewport) {
		const { page, wrong, close } = await visit(address, { viewport });
		await running(page);
		const ids = await page.evaluate(() => [...document.querySelectorAll("section")].map(s => s.id));
		for (const id of ids) {
			await goTo(page, id);
			await sharp(page, id);
			const built = await play(page, id === "top" ? 24 : 34);
			assert.equal(built.section, id, name);
			assert.equal(built.missing, 0, `${name} ${id}: still missing ${built.missing}`);
			if (id !== "top") assert.equal(built.shown, built.looks, `${name} ${id}: stuck at look ${built.shown}`);
			await shot(page, `${name}-${id}`);
			// knocked down, it is built again
			await page.evaluate(async () => {
				const { world } = await import("/assets/js/world.js"), s = world.active;
				const { blast } = await import("/assets/js/cubes.js"), { hurt } = await import("/assets/js/letters.js"), { topple } = await import("/assets/js/crew.js");
				if (s.hero) topple(s, s.w / 2); else blast(s, ...s.cubes[0].seen);
				for (const l of s.letters) hurt(s, l, 5);
			});
			const fallen = await play(page, 1);
			assert.ok(fallen.missing > 0, `${name} ${id}: nothing fell`);
			await shot(page, `${name}-${id}-down`);
			assert.equal((await play(page, 50)).missing, 0, `${name} ${id}: not built again`);
		}
		assert.ok(await fits(page), `${name}: wider than the window`);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	}

	const allStills = async (page, name) => {
		await page.waitForFunction(() => document.documentElement.className === "" && document.querySelector("footer, #contact .mail") && document.querySelectorAll("img.still").length === document.querySelectorAll("section").length).catch(() => { throw Error(`${name}: no plain page`); });
		assert.ok(!(await page.evaluate(() => document.body.innerText)).includes("<img"), `${name}: markup for all to read`);
	};
	const plain = async (name, address, options, prepare, check = () => {}, waitUntil) => {
		const { page, wrong, close } = await visit(address, options, prepare, waitUntil);
		await allStills(page, name);
		assert.ok(await page.locator("h1").isVisible(), name);
		assert.notEqual(await page.locator("h1").evaluate(el => getComputedStyle(el).color), "rgba(0, 0, 0, 0)", `${name}: invisible title`);
		assert.equal(await page.locator("canvas, .era").count(), 0, `${name}: leftovers`);
		assert.equal(await page.locator(":is(form, .motion, .sound):visible").count(), 0, `${name}: controls that do nothing`);
		assert.ok(await fits(page), `${name}: wider than the window`);
		assert.ok(await page.evaluate(() => [...document.querySelectorAll("main a *")].every(el => getComputedStyle(el).fontWeight === getComputedStyle(el.closest("a")).fontWeight)), `${name}: a link in two weights`);
		await check(page);
		if (SHOTS) {
			await page.evaluate(() => { for (const img of document.images) img.loading = "eager"; });
			await page.waitForTimeout(500);
			await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
		}
		await close();
		console.log("ok", name);
		return wrong;
	};

	/** Without scripts nothing can be waited for: the page simply has to be there. */
	async function plainNoScript(name, address, viewport) {
		const { page, wrong, close } = await visit(address, { viewport, javaScriptEnabled: false });
		assert.ok(await page.locator("h1").isVisible(), name);
		assert.equal(await page.locator("img.still").count(), await page.locator("section").count(), name);
		assert.equal(await page.locator("form").isVisible(), false, name);
		assert.ok(await fits(page), `${name}: wider than the window`);
		if (SHOTS) {
			for (const image of await page.locator("img.still").all()) await image.scrollIntoViewIfNeeded();
			await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
		}
		assert.ok(await page.locator("#contact").evaluate(el => el.offsetHeight <= innerHeight), `${name}: the title and the mail address are not in one screen`);
		// (whoever reads better with more air between the letters: WCAG 1.4.12)
		await page.evaluate(() => { document.head.append(Object.assign(document.createElement("style"), { textContent: "* { letter-spacing: .12em !important; word-spacing: .16em !important; }" })); });
		assert.ok(await fits(page), `${name}: wider than the window once the letters are spaced`);
		await close();
		console.log("ok", name);
		return wrong;
	}

	return { browser, origin, visit, shot, fits, heading, play, goTo, sharp, show, allStills, plain, plainNoScript };
}

module.exports = { DESKTOP, TABLET, PHONE, SMALL, LARGE, COARSE, SHOTS, hands };
