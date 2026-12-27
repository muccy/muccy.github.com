// Goes through the site in a real browser and fails if anything is broken. See tools/browser.js for Playwright.
// SHOTS=/some/directory keeps a picture of every state it looks at.
const assert = require("node:assert/strict"), http = require("node:http"), path = require("node:path");
const { running, withSite } = require("./browser.js");

const DESKTOP = { width: 1440, height: 900 }, TABLET = { width: 700, height: 900 }, PHONE = { width: 390, height: 844 }, SMALL = { width: 320, height: 568 }, LARGE = { width: 1728, height: 1117 };
const { SHOTS } = process.env;
/** For the tests that keep no picture and measure none. */
const COARSE = .25;

withSite(async (browser, origin) => {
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

	const only = process.argv[2];
	let ran = 0;
	const run = async (name, task) => { if (!only || name.includes(only)) { ran++; await task(name); } };

	for (const [lang, address] of [["en", "/"], ["it", "/it/"]]) for (const [size, viewport] of [["desktop", DESKTOP], ["phone", PHONE], ["tablet", TABLET]])
		await run(`show-${lang}-${size}`, name => show(name, address, viewport));

	// the most pixels the show ever draws: a large window of a sharp screen
	await run("large", async name => {
		const { page, wrong, close } = await visit("/it/", { viewport: LARGE, deviceScaleFactor: 2 });
		await running(page);
		for (const id of ["top", "imagonist"]) {
			await goTo(page, id);
			await sharp(page, id);
			assert.equal((await play(page, 34)).missing, 0, `${name} ${id}: not built`);
			await shot(page, `${name}-${id}`);
		}
		assert.ok(await fits(page), `${name}: wider than the window`);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	for (const [lang, address] of [["en", "/"], ["it", "/it/"]]) for (const [size, viewport] of [["desktop", DESKTOP], ["phone", PHONE]])
		await run(`plain-${lang}-${size}`, async name => assert.deepEqual(await plainNoScript(name, address, viewport), []));

	for (const [lang, address] of [["en", "/"], ["it", "/it/"]]) {
		await run(`small-${lang}-plain`, async name => assert.deepEqual(await plainNoScript(name, address, SMALL), []));
		await run(`small-${lang}`, async name => {
			const { page, wrong, close } = await visit(address, { viewport: SMALL });
			await running(page);
			await shot(page, name);
			assert.ok(await fits(page), `${name}: wider than the window`);
			assert.deepEqual(wrong, [], name);
			await close();
			console.log("ok", name);
		});
	}
	// a browser from before some of the stylesheet's words: what it does not know must not matter
	await run("plain-old-css", async name => {
		const { page, close } = await visit("/", { javaScriptEnabled: false }, page => page.route("**/site.css", async route => {
			const answer = await route.fetch();
			await route.fulfill({ response: answer, body: (await answer.text()).replace(/svh/g, "xyz").replace(/color-mix/g, "colour-mix") });
		}));
		const sizes = await page.locator("img.still").evaluateAll(all => all.map(img => img.getBoundingClientRect().height));
		assert.ok(sizes.every(height => height < DESKTOP.height * .5), `${name}: ${sizes}`);
		if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
		await close();
		console.log("ok", name);
	});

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

	await run("fallback-no-module", name => plain(name, "/", {}, page => page.route("**/main.js", route => route.abort())));
	await run("fallback-old-browser", name => plain(name, "/", {}, page => page.route("**/looks.js", route => route.fulfill({ contentType: "text/javascript", body: "throw Error('too old')" }))));
	await run("fallback-no-webgl", name => plain(name, "/", {}, page => page.addInitScript(() => {
		const get = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === "webgl2" ? null : get.call(this, kind, ...rest); };
	})));
	await run("fallback-forced-colors", async name => {
		const asked = [];
		// the show does not start on top of the plain page later: nothing of it is even asked for
		await plain(name, "/", { forcedColors: "active" }, page => page.on("request", request => { asked.push(new URL(request.url()).pathname); }), async page => {
			await page.waitForTimeout(1000);
			assert.deepEqual(asked.filter(path => path.startsWith("/assets/js/")), [], name);
			assert.equal(await page.locator("canvas, .era").count(), 0, `${name}: the show has started anyway`);
		});
		// high contrast asked for while the show runs
		const { page, close } = await visit("/");
		await running(page);
		await page.emulateMedia({ forcedColors: "active" });
		await page.waitForFunction(() => document.documentElement.className === "" && !document.querySelector("canvas")).catch(() => { throw Error(`${name}: the show stays under the forced colours`); });
		await close();
	});
	await run("fallback-no-worker", name => plain(name, "/", {}, page => page.addInitScript(() => {
		window.Worker = class extends EventTarget { postMessage() { setTimeout(() => this.onerror?.(new Event("error"))); } terminate() {} };
	})));
	// a graphics card that never gets ready, and never says so
	await run("fallback-silent-worker", async name => {
		await plain(name, "/", {}, page => page.addInitScript(() => {
			window.Worker = class extends EventTarget { postMessage() {} terminate() {} };
		}), page => page.evaluate(() => sessionStorage.getItem("plain")).then(kept => assert.equal(kept, "1", `${name}: the next page would wait again`)));
	});
	// ...and one that did get ready: its time runs out later, and must change nothing
	await run("in-time", async name => {
		const { page, close } = await visit("/");
		await running(page);
		await page.evaluate(async () => { const { world } = await import("/assets/js/world.js"); world.paused = true; world.patience = 0; });
		await page.waitForTimeout(1000);
		assert.equal(await page.evaluate(() => sessionStorage.getItem("plain")), null, `${name}: the next page would be plain`);
		assert.ok(await page.evaluate(() => document.documentElement.classList.contains("js")), `${name}: the show has gone`);
		await close();
		console.log("ok", name);
	});
	await run("fallback-no-font", name => plain(name, "/", {}, page => page.route("**/roboto-flex-black-60.woff2", route => route.abort())));

	await run("fallback-late-font", async name => {
		const waiting = [];
		// (nor does the page finish loading before its fonts, and a picture of it waits for them)
		await plain(name, "/", {}, page => page.route("**/roboto-flex-black-60.woff2", route => { waiting.push(route); }), async page => {
			assert.equal(await page.evaluate(() => sessionStorage.getItem("plain")), null, `${name}: the next pages are plain as well`);
			for (const route of waiting) await route.abort();
		}, "commit");
	});

	// the stylesheet is the last to arrive: nobody measures a title or takes a colour before it
	await run("late-style", async name => {
		const look = async late => {
			const { page, wrong, close } = await visit("/it/", {}, page => page.route("**/site.css", async route => { await new Promise(done => setTimeout(done, late)); await route.continue(); }));
			await running(page);
			const seen = await page.evaluate(async () => {
				const { sections } = await import("/assets/js/world.js");
				return sections.map(s => ({ id: s.id, colours: s.colours, letters: s.letters.map(l => [l.char, l.face, Math.round(l.X), Math.round(l.Y)].join(" ")) }));
			});
			assert.deepEqual(wrong, [], name);
			await close();
			return seen;
		};
		assert.deepEqual(await look(2500), await look(0), `${name}: not the same titles and colours`);
		console.log("ok", name);
	});
	await run("fallback-no-style", async name => {
		const { page, close } = await visit("/", {}, page => page.route("**/site.css", route => route.abort()));
		await allStills(page, name);
		assert.equal(await page.locator("script[src$='/main.js']").count(), 0, `${name}: the show starts all the same`);
		assert.equal(await page.evaluate(() => sessionStorage.getItem("plain")), null, `${name}: the next pages are plain as well`);
		await close();
		console.log("ok", name);
	});
	// an error of somebody else's (an extension, the browser of an app) while the page is still arriving
	await run("fallback-early-error", async name => {
		let arrive;
		const { page, close } = await visit("/", {}, async page => {
			await page.addInitScript(() => setTimeout(() => { throw Error("not ours"); }, 500));
			await page.route("**/site.css", route => new Promise(done => { arrive = () => done(route.continue()); }));
		}, "commit");
		await page.waitForFunction(() => document.documentElement?.className === "" && document.documentElement.dataset.scripts === "", null, { polling: 100 });
		arrive();
		await allStills(page, name);
		await close();
		console.log("ok", name);
	});

	// whatever fails while the show ends, the plain page comes back
	await run("fallback-broken-end", name => plain(name, "/", {}, page => page.addInitScript(() => {
		addEventListener("load", async () => {
			const { world } = await import("/assets/js/world.js"), measure = Element.prototype.getBoundingClientRect;
			while (world.time < .1) await new Promise(done => setTimeout(done, 100));
			Element.prototype.getBoundingClientRect = function () { if (document.documentElement.className) throw Error("broken"); return measure.call(this); };
		});
	})));

	await run("not-found", async name => {
		const { page, close } = await visit("/it/nowhere/at-all");
		assert.equal(await page.locator("img").evaluate(img => img.decode().then(() => true)), true, name);
		assert.ok(await fits(page), `${name}: wider than the window`);
		await shot(page, name);
		await page.locator("a[href='/it/']").click();
		assert.equal(await page.evaluate(() => document.documentElement.lang), "it", name);
		await close();
		console.log("ok", name);
	});

	await run("motion", async name => {
		const { page, wrong, close } = await visit("/");
		// one picture at a time: left to run, a slow machine would be given the plain page in the middle of the test
		const still = async () => { await running(page); await play(page, 0); };
		await still();
		await goTo(page, "fascino");
		await page.evaluate(() => { document.querySelector(".dock .sound").click(); });
		const state = () => page.evaluate(async () => {
			const { calm } = await import("/assets/js/util.js"), { isOn } = await import("/assets/js/sound.js");
			return { calm, sound: isOn(), focused: document.activeElement.matches(".dock .motion"), top: document.querySelector("#fascino .body").getBoundingClientRect().top };
		});
		const button = page.locator(".dock .motion"), before = await state();
		assert.equal(before.calm, false, name);
		await play(page, .1);
		await button.waitFor({ state: "visible" });
		await button.focus();
		for (const stopped of [true, false]) {
			await page.keyboard.press("Enter");
			assert.equal((await play(page, stopped ? 3 : 14)).missing, 0, `${name}: something is not in its place`);
			const now = await state();
			assert.deepEqual([now.calm, now.sound, now.focused], [stopped, true, true], name);
			assert.equal(await page.locator(".dock .sound").isDisabled(), stopped, `${name}: the sound button promises what nobody will hear`);
			assert.ok(Math.abs(now.top - before.top) < 4, `${name}: the reader has lost the place`);
			await sharp(page, "fascino");
			await play(page, .1);
			await shot(page, `${name}-${stopped ? "stopped" : "started"}`);
			// the choice holds on the next page as well
			assert.equal(await page.evaluate(() => sessionStorage.getItem("calm")), String(stopped), name);
		}
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	await run("calm", async name => {
		const { page, wrong, close } = await visit("/", { reducedMotion: "reduce" });
		await running(page);
		assert.equal((await play(page, .1)).missing, 0, name);
		await shot(page, name);
		await goTo(page, "imagonist");
		await sharp(page, "imagonist");
		assert.equal((await play(page, .1)).missing, 0, name);
		await shot(page, `${name}-imagonist`);
		// the real loop, after a jump: everybody is found in place, nobody frozen on the way there
		await page.evaluate(async () => {
			const { world } = await import("/assets/js/world.js");
			world.paused = false;
			location.hash = "good";
			while (world.active.id !== "good" || world.restless) await new Promise(done => setTimeout(done, 30));
			world.paused = true;
		});
		const restless = await page.evaluate(async () => {
			const { crewOf, world } = await import("/assets/js/world.js"), s = world.active;
			return crewOf(s).filter(m => m.x > 0 && m.x < s.w && (!m.mark || m.arms > .05 || Math.abs(m.y - m.ground) > 1)).length;
		});
		assert.equal(restless, 0, `${name}: somebody is frozen half-way`);
		await page.waitForTimeout(500);
		await shot(page, `${name}-good`);
		// on another size of the window or in another language everybody stays by the object, and nobody forms the pyramid over it
		await page.evaluate(async () => { (await import("/assets/js/world.js")).world.paused = false; });
		const strays = change => page.evaluate(async change => {
			const { crewOf, world } = await import("/assets/js/world.js"), s = world.active, { w } = s, nap = ms => new Promise(done => setTimeout(done, ms));
			if (change === "language") document.querySelector(".dock .language").click();
			while (change === "language" ? document.documentElement.lang !== "it" : s.w === w && innerWidth !== w) await nap(50);
			await nap(1000);
			while (world.restless) await nap(50);
			return [s.id, crewOf(s).filter(m => m.st === "on" || m.x > 0 && m.x < s.w && !m.mark).length];
		}, change);
		await page.setViewportSize({ width: DESKTOP.width - 120, height: DESKTOP.height });
		assert.deepEqual(await strays("size"), ["good", 0], `${name}: after another size`);
		assert.deepEqual(await strays("language"), ["good", 0], `${name}: after another language`);
		await shot(page, `${name}-changed`);
		// left alone it stops working altogether, until something happens
		const steps = await page.evaluate(async () => {
			const { world } = await import("/assets/js/world.js"), nap = ms => new Promise(done => setTimeout(done, ms));
			world.paused = false;
			let before = -1;
			for (let i = 0; i < 60 && before !== world.time; i++) { before = world.time; await nap(1000); }
			const asleep = before === world.time;
			scrollBy({ top: -innerHeight * 2, behavior: "instant" });
			for (let i = 0; i < 100 && before === world.time; i++) await nap(100);
			return [asleep, before !== world.time];
		});
		assert.deepEqual(steps, [true, true], `${name}: works for nothing, or does not wake up`);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	await run("language", async name => {
		const { page, wrong, close } = await visit("/");
		await running(page);
		const english = await heading(page, "h1");
		await page.locator(".buttons .sound").click();
		await page.locator(".buttons .language").click();
		await page.waitForURL("**/it/");
		assert.equal(await page.evaluate(() => document.documentElement.lang), "it");
		assert.equal(await page.locator(".told").textContent(), "Ora la pagina è in italiano.", `${name}: whoever listens is not told`);
		assert.notEqual(await heading(page, "h1"), english);
		assert.equal(await page.title(), await page.evaluate(async () => new DOMParser().parseFromString(await (await fetch("/it/")).text(), "text/html").title));
		assert.equal(await page.locator(".buttons .sound").getAttribute("aria-pressed"), "true", "the sound button forgot");
		assert.equal(await page.locator(".dock .language").getAttribute("href"), "/");
		// the new letters are seen while they are blown up, and come one after the other
		const swelling = await page.evaluate(async () => {
			const { hero, missing, world } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), { cut } = await import("/assets/js/glyphs.js");
			world.paused = true;
			const arrivals = new Set();
			let unseen = 0;
			for (let i = 0, left = missing(hero); i < 60 * 40 && left; i++) {
				step(1 / 60);
				cut(hero);
				unseen += hero.letters.filter(l => (l.st === "grow" || l.st === "rise") && !(l.atlas && hero.atlas)).length;
				const now = missing(hero);
				if (now < left) arrivals.add(i);
				left = now;
				// the drawing of the letters goes on beside the show
				if (i % 6 === 0) await new Promise(done => setTimeout(done, 5));
			}
			return { unseen, arrivals: arrivals.size, letters: hero.letters.length };
		});
		// the titles further down get their new letters before anybody comes back to them
		await page.evaluate(async () => { const { sections } = await import("/assets/js/world.js"); while (sections.some(s => !s.sharp || s.cutting)) await new Promise(done => setTimeout(done, 100)); });
		assert.equal(swelling.unseen, 0, `${name}: letters are blown up unseen`);
		assert.ok(swelling.arrivals > swelling.letters * .5, `${name}: the letters come all together`);
		assert.equal((await play(page, 24)).missing, 0, name);
		await shot(page, name);
		// back before the other page has its answer: it is the same place, not one more
		let answer;
		const held = new Promise(done => { answer = done; }), steps = await page.evaluate(async () => { (await import("/assets/js/world.js")).world.paused = false; return history.length; });
		await page.route(url => url.pathname === "/", async route => { await held; await route.continue(); });
		const asked = page.waitForRequest(url => new URL(url.url()).pathname === "/");
		await page.evaluate(() => document.querySelector(".buttons .language").click());
		await asked;
		await page.evaluate(() => history.back());
		await page.waitForURL(url => url.pathname === "/");
		answer();
		await page.waitForFunction(() => document.documentElement.lang === "en");
		await page.waitForTimeout(300);
		assert.equal(await heading(page, "h1"), english);
		assert.equal(await page.evaluate(() => history.length), steps, `${name}: one step too many in the history`);
		await page.goForward();
		await page.waitForFunction(() => document.documentElement.lang === "it");
		await page.goBack();
		await page.waitForFunction(() => document.documentElement.lang === "en");
		// a link of the menu is not a way back: the other language still comes
		await page.route(url => url.pathname === "/it/", async route => { await new Promise(done => setTimeout(done, 1500)); await route.continue(); });
		await page.evaluate(() => { document.querySelector(".buttons .language").click(); document.querySelector("nav a[href$='#contact']").click(); });
		await page.waitForFunction(() => document.documentElement.lang === "it");
		await page.goBack();
		await page.waitForFunction(() => document.documentElement.lang === "en");
		await page.evaluate(() => { location.hash = "good"; });
		await page.waitForTimeout(300);
		assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	// (Safari and Firefox drop what is being fetched as soon as somebody leaves: only with BROWSER=webkit or firefox can this fail)
	await run("leaving", async name => {
		const elsewhere = http.createServer((_, answer) => setTimeout(() => answer.writeHead(200, { "Content-Type": "text/html" }).end("elsewhere"), 300));
		await new Promise(done => elsewhere.listen(0, "127.0.0.1", done));
		const there = `http://127.0.0.1:${elsewhere.address().port}/`;
		// a link on a phone of Apple's, where nothing is said to whoever leaves; and any other way out
		for (const byLink of [true, false]) {
			const { page, close } = await visit("/", { viewport: PHONE });
			await page.route(url => url.pathname === "/it/", async route => { await new Promise(done => setTimeout(done, 1500)); await route.continue().catch(() => {}); });
			await running(page, COARSE);
			await page.evaluate(([there, byLink]) => {
				const link = document.querySelector(".more a");
				link.href = there;
				if (byLink) addEventListener("beforeunload", e => e.stopImmediatePropagation(), true);
				document.querySelector(".buttons .language").click();
				setTimeout(() => byLink ? link.click() : location.assign(there), 100);
			}, [there, byLink]);
			await page.waitForURL(url => url.pathname === "/it/" || url.href === there, { waitUntil: "commit" });
			assert.equal(page.url(), there, `${name}: brought back, ${byLink ? "by a link" : "by another way"}`);
			await close();
		}
		elsewhere.close();
		console.log("ok", name);
	});

	// the browser scrolls before the show can draw: what comes next is ready, and what is not leaves the page as it is under it
	await run("ahead", async name => {
		const { page, wrong, close } = await visit("/", { viewport: PHONE });
		await running(page, COARSE);
		await page.evaluate(async () => { const { world, sections } = await import("/assets/js/world.js"); while (!sections.every(s => s.sharp && !s.cutting)) await new Promise(done => setTimeout(done, 30)); world.paused = true; });
		const seen = await page.evaluate(async () => {
			const { sections } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), { paint } = await import("/assets/js/paint.js");
			const s = sections[2], { offsetTop, offsetHeight } = s.el, seen = {};
			const go = (what, top) => {
				scrollTo({ top, behavior: "instant" });
				for (let i = 0; i < 3; i++) { step(1 / 60); paint(); }
				seen[what] = [s.canvas.width > 0, getComputedStyle(s.canvas).display !== "none", getComputedStyle(s.title).color !== "rgba(0, 0, 0, 0)"];
			};
			go("coming", offsetTop - innerHeight - 10);
			go("read", offsetTop);
			go("left", document.documentElement.scrollHeight);
			go("coming back", offsetTop + offsetHeight + 10);
			return seen;
		});
		const drawn = [true, true, false];
		assert.deepEqual(seen, { coming: drawn, read: drawn, left: [false, false, true], "coming back": drawn }, name);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	/** How far the last line to read is from the top of the window. */
	const reading = page => page.evaluate(() => document.querySelector("#contact .body").getBoundingClientRect().top);
	await run("place", async name => {
		for (const viewport of [DESKTOP, PHONE]) {
			const { page, wrong, close } = await visit("/", { viewport });
			await running(page, COARSE);
			await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
			await page.evaluate(async () => { const { world } = await import("/assets/js/world.js"); while (world.active.id !== "contact") await new Promise(done => setTimeout(done, 30)); });
			const before = await reading(page), same = async what => { const now = await reading(page); assert.ok(Math.abs(now - before) < 40, `${name} ${viewport.width}: ${what} moved the text from ${before} to ${now}`); };
			// on a phone the buttons are there only for whoever scrolls back
			await page.locator(".dock .language").evaluate(link => link.click());
			await page.waitForFunction(() => document.documentElement.lang === "it");
			await same("another language");
			await page.goBack();
			await page.waitForFunction(() => document.documentElement.lang === "en");
			await same("the first language again");
			// the graphics card goes and never comes back: the plain page, at the same place
			await page.evaluate(async () => { (await import("/assets/js/gpu.js")).gl.getExtension("WEBGL_lose_context").loseContext(); });
			await page.waitForFunction(() => document.documentElement.className === "");
			assert.equal(await page.locator("canvas, .era").count(), 0, `${name}: leftovers`);
			assert.equal(await page.locator("img.still").count(), await page.locator("section").count(), name);
			await same("the plain page");
			assert.deepEqual(wrong, [], name);
			await close();
		}
		console.log("ok", name);
	});

	/** Whether the hint of the word field can be read whole. */
	const hinted = page => page.evaluate(() => {
		const field = document.querySelector("form input"), hint = document.createElement("span"), { font, letterSpacing } = getComputedStyle(field, "::placeholder");
		Object.assign(hint.style, { font, letterSpacing, position: "absolute", whiteSpace: "nowrap" });
		hint.textContent = field.placeholder;
		document.body.append(hint);
		const wide = hint.getBoundingClientRect().width;
		hint.remove();
		return wide <= field.clientWidth;
	});

	// whoever arrives at a section by its address reads while the show gets ready: the stylesheet keeps the room that the show will take
	await run("room", async name => {
		// phones whose browser shows its bars
		const bars = [[390, 664], [360, 660], [412, 730]].map(([width, height]) => ({ width, height })), narrow = [SMALL, { width: 640, height: 360 }];
		for (const [viewport, address] of [...[DESKTOP, PHONE, { width: 1280, height: 720 }, { width: 844, height: 390 }].map(size => [size, "/"]), ...[...bars, ...narrow].flatMap(size => [[size, "/"], [size, "/it/"]])]) {
			const page = await browser.newPage({ viewport }), places = () => page.evaluate(() => [...document.querySelectorAll("section")].map(s => s.querySelector(".lede, .body").getBoundingClientRect().top - s.getBoundingClientRect().top));
			let start;
			const held = new Promise(resolve => { start = resolve; });
			await page.route("**/main.js", async route => { await held; await route.continue(); });
			// there vh is the window without bars, svh and innerHeight the one with them: here they would be the same
			if (bars.includes(viewport)) await page.route("**/site.css", async route => {
				const response = await route.fetch(), px = high => (_, n) => n * high / 100 + "px";
				await route.fulfill({ response, body: (await response.text()).replace(/(\d*\.?\d+)svh/g, px(viewport.height)).replace(/(\d*\.?\d+)vh/g, px(viewport.height + 81)) });
			});
			await page.goto(origin + address, { waitUntil: "commit" });
			await page.waitForFunction(() => document.querySelector("#contact .body") && document.styleSheets.length && [...document.fonts].filter(f => f.status === "loaded").length > 1 && [...document.fonts].every(f => f.status !== "loading"));
			const before = await places();
			start();
			await running(page, COARSE);
			const after = await places(), moved = after.map((y, i) => Math.round(y - before[i]));
			assert.ok(Math.abs(moved[0]) < 20 && moved.every(y => Math.abs(y) < 100), `${name} ${address} ${viewport.width}x${viewport.height}: the text of the sections moves by ${moved}`);
			assert.ok(await hinted(page), `${name} ${address} ${viewport.width}: the hint of the word field is cut`);
			if (bars.includes(viewport)) assert.ok(await page.evaluate(() => document.querySelector("#top .language").getBoundingClientRect().bottom <= innerHeight - 8), `${name} ${address} ${viewport.width}: the buttons are not in the first screen`);
			await page.close();
		}
		console.log("ok", name);
	});

	// whoever reads in letters twice as big loses no word at the edge, and the form stays in its column
	await run("enlarged", async name => {
		for (const viewport of [SMALL, { width: 1280, height: 800 }]) for (const javaScriptEnabled of [true, false]) {
			const page = await browser.newPage({ viewport, javaScriptEnabled });
			await page.route("**/site.css", async route => { const response = await route.fetch(); await route.fulfill({ response, body: "html { font-size: 32px; }" + await response.text() }); });
			await page.goto(origin + "/it/");
			if (javaScriptEnabled) await running(page, COARSE);
			for (const part of await page.locator("nav a, .lede, .story, .points li, .facts > *, .mail, .more a").all()) assert.ok(await part.evaluate(e => e.getBoundingClientRect().right <= innerWidth && (getComputedStyle(e).display === "inline" || e.scrollWidth <= e.clientWidth + 2)), `${name} ${viewport.width}, ${javaScriptEnabled ? "show" : "plain page"}: cut at the edge: ${await part.textContent()}`);
			assert.ok(await page.locator(".skip").evaluate(e => e.getBoundingClientRect().bottom) < -2, `${name} ${viewport.width}: the hidden link shows its edge`);
			if (javaScriptEnabled) assert.ok(await hinted(page), `${name} ${viewport.width}: the hint of the word field is cut`);
			if (javaScriptEnabled) assert.ok(await page.evaluate(() => document.querySelector("form").getBoundingClientRect().right <= document.querySelector(".low").getBoundingClientRect().right + 1), `${name} ${viewport.width}: the form over the team`);
			await page.close();
		}
		console.log("ok", name);
	});

	await run("reload", async name => {
		for (const [viewport, address] of [[DESKTOP, "/#imagonist"], [DESKTOP, "/"], [PHONE, "/"]]) {
			const { page, wrong, close } = await visit(address, { viewport });
			await running(page, COARSE);
			await page.evaluate(() => { document.querySelector("#blogo .body").scrollIntoView({ block: "center" }); });
			await page.waitForFunction(() => history.state?.reading?.id === "blogo");
			const again = async () => {
				// (this machine may be judged too slow for the show, which would then not start again; and the pictures still to be drawn would keep the next page waiting)
				await page.evaluate(async () => { (await import("/assets/js/world.js")).world.paused = true; sessionStorage.clear(); });
				await page.reload();
			};
			const where = () => page.evaluate(() => document.querySelector("#blogo .body").getBoundingClientRect().top), before = await where();
			await again();
			await running(page, COARSE);
			await page.waitForTimeout(500);
			const now = await where();
			assert.ok(Math.abs(now - before) < 40, `${name} ${viewport.width} ${address}: the text went from ${before} to ${now}`);
			// started again as soon as the scroll is noted, it does not go back to the place that was read before
			await page.evaluate(() => { document.querySelector("#tannico .body").scrollIntoView({ block: "center", behavior: "instant" }); });
			await page.waitForFunction(() => history.state?.reading?.id === "tannico", null, { polling: 20 });
			await again();
			await running(page, COARSE);
			assert.ok(await page.evaluate(() => { const { top, bottom } = document.querySelector("#tannico").getBoundingClientRect(); return top < innerHeight && bottom > 0; }), `${name} ${viewport.width} ${address}: back at an old place`);
			assert.deepEqual(wrong, [], name);
			await close();
		}
		// whoever comes for a section finds its beginning
		const { page, close } = await visit("/#blogo");
		await running(page, COARSE);
		assert.ok(Math.abs(await page.evaluate(() => document.querySelector("#blogo").getBoundingClientRect().top)) < 2, `${name}: not at the section asked for`);
		await close();
		console.log("ok", name);
	});

	await run("pace", async name => {
		const { page, close } = await visit("/");
		await running(page);
		const seen = await page.evaluate(async () => {
			const { world } = await import("/assets/js/world.js"), { forget, govern } = await import("/assets/js/pace.js");
			world.paused = true;
			/** The quality after this many seconds of pictures that take ms(quality, milliseconds from the start), or "hopeless". */
			const after = (seconds, ms) => {
				forget();
				for (let t = 0; t < seconds * 1000; t += ms(world.quality, t)) if (govern(ms(world.quality, t))) return "hopeless";
				return world.quality;
			};
			return [after(10, () => 16), after(30, q => 40 * q * q), after(30, q => Math.ceil(28 * q * q / 16.7) * 16.7), after(30, () => 33), after(30, (q, t) => t < 5000 ? 60 * q : 16), after(30, (q, t) => (t < 8000 ? 28 : 45) * q * q), after(40, (q, t) => t < 10000 ? 33 : Math.max(33, 80 * q * q)), after(40, (q, t) => t < 10000 ? 33 : Math.max(33, 60 * q * q)), after(120, (q, t) => t % 20000 < 18000 ? 33 : 50), after(60, (q, t) => t < 8000 ? Math.max(33, 45 * q * q) : 16), after(80, (q, t) => t < 12000 && !(t > 6000 && t < 7500) ? 60 * q : 16), after(60, (q, t) => t > 20000 && t < 23000 ? 90 : 33), after(60, () => 400), after(60, () => 3000)];
		});
		const [fast, slower, beats, saving, late, warm, saved, saver, brief, busy, relief, stalled, ...hopeless] = seen;
		assert.equal(fast, 1, name);
		assert.ok(slower < 1, `${name}: a machine that coarser pictures help stays at ${slower}`);
		assert.ok(beats < 1, `${name}: a screen that shows pictures at even beats stays at ${beats}`);
		assert.equal(saving, 1, `${name}: coarser pictures that do not help`);
		assert.equal(late, 1, `${name}: a machine that was busy only at the beginning stays at ${late}`);
		assert.ok(warm < .8, `${name}: a machine that slows down later stays at ${warm}`);
		for (const quality of [saved, saver]) assert.ok(quality < 1, `${name}: a machine that saves power, and slows down later, stays at ${quality}`);
		assert.equal(brief, 1, `${name}: a machine that saves power, and is busy now and then, stays at ${brief}`);
		for (const quality of [busy, relief, stalled]) assert.equal(quality, 1, `${name}: a machine that was busy for a while stays at ${quality}`);
		assert.deepEqual(hopeless, ["hopeless", "hopeless"], name);
		await close();
		console.log("ok", name);
	});

	// at rest only the stage is drawn again: the picture has to be the same as a whole one
	await run("resting", async name => {
		const { page, close } = await visit("/", { viewport: PHONE });
		await running(page);
		await play(page, 0);
		await page.evaluate(() => { scrollTo({ top: document.querySelector("#good").offsetTop, behavior: "instant" }); });
		await sharp(page, "good");
		const [quietly, different] = await page.evaluate(async () => {
			const { sections, world } = await import("/assets/js/world.js"), { quiet, step } = await import("/assets/js/show.js"), { paint } = await import("/assets/js/paint.js");
			const s = sections.find(s => s.id === "good"), pixels = () => s.pen.getImageData(0, 0, s.canvas.width, s.canvas.height).data;
			world.paused = true;
			for (let i = 0; i < 60 * 60 && (i < 60 || !quiet()); i++) step(1 / 60);
			paint();
			for (let i = 0; i < 20; i++) step(1 / 60);
			paint(true);
			const part = pixels();
			paint();
			const whole = pixels();
			return [quiet(), part.reduce((n, v, i) => n + (Math.abs(v - whole[i]) > 2), 0)];
		});
		assert.ok(quietly, `${name}: it never rests`);
		assert.equal(different, 0, `${name}: something moves outside the stage`);
		await close();
		console.log("ok", name);
	});

	// every line of a title shares an edge with its text, and at the end they share a centre
	await run("aligned", async name => {
		for (const [width, height] of [[390, 844], [700, 900], [740, 360], [844, 390], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1728, 1117]]) {
			const { page, close } = await visit("/", { viewport: { width, height } });
			await running(page, COARSE);
			const off = await page.evaluate(async () => {
				const { sections } = await import("/assets/js/world.js");
				const middle = ({ left, right }) => (left + right) / 2, box = el => el.getBoundingClientRect(), seen = [];
				for (const s of sections.filter(s => s.el.querySelector(".story"))) {
					const text = box(s.el.querySelector(s.stage.side < 0 ? ".story" : ".role")).left;
					seen.push(box(s.caption).left - text, ...s.letters.filter((l, i) => l.row !== s.letters[i - 1]?.row).map(l => l.X - l.hx + l.pad - text));
				}
				if (innerWidth >= 600) for (const el of document.querySelectorAll("#contact :is(.mail, .more)")) seen.push(middle(box(el)) - (sections.at(-1).titleLeft + sections.at(-1).titleRight) / 2);
				// (nor does anybody play under the buttons, where those have a strip beside the text)
				const { cx, pitch } = sections.find(s => s.id === "tmw").stage;
				if (innerWidth >= 1000 || innerHeight <= 520) seen.push(Math.max(0, cx + pitch + sections.find(s => s.id === "tmw").unit * .5 - box(document.querySelector(".dock")).left));
				return Math.max(...seen.map(Math.abs));
			});
			assert.ok(off < 3, `${name} ${width}: off by ${off}`);
			await close();
		}
		console.log("ok", name);
	});

	await run("end", async name => {
		for (const [width, height] of [[700, 900], [1024, 768], [1280, 720], [1366, 625], [1440, 780], [1440, 900], [1920, 950]]) for (const address of ["/", "/it/"]) {
			const { page, close } = await visit(address, { viewport: { width, height } });
			await running(page, COARSE);
			await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
			const top = await page.evaluate(async () => {
				const s = (await import("/assets/js/world.js")).sections.at(-1);
				return Math.min(...s.letters.map(l => l.Y - l.hy + l.pad)) + s.el.getBoundingClientRect().top;
			});
			assert.ok(top > 8, `${name} ${address} ${width}x${height}: the last title is cut (${top})`);
			await close();
		}
		console.log("ok", name);
	});

	// the reader's own text size changes the height of every text while the show runs: the drawing follows, never stretched
	for (const reducedMotion of ["no-preference", "reduce"]) await run(`taller-${reducedMotion}`, async name => {
		const { page, wrong, close } = await visit("/", { viewport: PHONE, reducedMotion });
		await running(page);
		await play(page, 0);
		const high = () => page.evaluate(() => document.querySelector("#lede").offsetHeight), before = await high();
		await page.evaluate(() => { document.documentElement.style.fontSize = "24px"; });
		assert.ok(await high() > before * 1.3, `${name}: the text ignores the size asked for`);
		const stretched = () => page.evaluate(async () => {
			const { world, sections } = await import("/assets/js/world.js");
			world.paused = false;
			const wrong = () => sections.filter(({ el, visible, canvas }) => visible && Math.abs(canvas.height / canvas.width / (el.clientHeight / el.clientWidth) - 1) > .01).map(s => s.id);
			for (let i = 0; i < 200 && wrong().length; i++) await new Promise(done => setTimeout(done, 50));
			world.paused = true;
			return wrong();
		});
		assert.deepEqual(await stretched(), [], `${name}: drawn at an old height`);
		await sharp(page, "top");
		assert.equal((await play(page, 24)).missing, 0, name);
		await shot(page, name);
		assert.ok(await fits(page), `${name}: wider than the window`);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	/** An act stays inside its section: no cube is ever cut by an edge, and the ball that is passed comes back. */
	await run("acts", async name => {
		for (const viewport of [DESKTOP, { width: 1280, height: 720 }, { width: 1024, height: 768 }]) {
			const { page, close } = await visit("/", { viewport });
			await running(page, COARSE);
			const highest = await page.evaluate(async () => {
				const { projection, sections, world } = await import("/assets/js/world.js"), { act, moveObject, seat } = await import("/assets/js/acts.js"), { turn } = await import("/assets/js/stage.js");
				world.paused = true;
				return Object.fromEntries(sections.filter(s => s.cubes.length).map(s => {
					let top = Infinity, aside = Infinity, across = 0;
					for (const b of s.cubes) b.st = "set";
					s.built = true;
					moveObject(s, 0, turn(s));
					act(s);
					const { at } = projection(s);
					while (s.act !== null) {
						moveObject(s, .02, turn(s));
						for (const b of s.cubes) { const [x, y, z] = seat(s, b); top = Math.min(top, at(x, y - s.cube, z - s.cube)[1]); aside = Math.min(aside, x - s.cube, s.w - x - s.cube); }
						across = Math.max(across, Math.abs(s.pose.origin[0] - s.stage.cx));
					}
					return [s.id, [Math.round(top), +s.leap.toFixed(2), Math.round(aside), Math.round(across)]];
				}));
			});
			for (const [id, [top, , aside]] of Object.entries(highest)) assert.ok(top >= 0 && aside >= 0, `${name} ${viewport.width}: ${id} leaves its section ${JSON.stringify(highest)}`);
			assert.ok(highest.tmw[3] > viewport.width * .08, `${name} ${viewport.width}: nobody passes the ball ${JSON.stringify(highest)}`);
			await close();
			console.log("ok", name, viewport.width, JSON.stringify(highest));
		}
	});

	await run("word", async name => {
		const { page, wrong, close } = await visit("/it/");
		await running(page);
		await play(page, 24);
		for (const [typed, letters] of [["Perché no?", "Perchéno?"], ["Łukasz Žižek ٣", "LukaszZizek"], ["<b>💥 'Così'", "b’Così’"], ["wwwwwwwwwwwwwwwwwwwwwwwwwwww", "wwwwwwwwwwwwwwwwwwwwwwwwwwww"], ["", null], ["", null]]) {
			await page.locator("input").fill(typed);
			await page.locator("form button").click();
			await sharp(page, "top");
			assert.equal((await play(page, 40)).missing, 0, `${name} ${typed}`);
			const now = await page.evaluate(async () => (await import("/assets/js/world.js")).hero.letters.map(l => l.char).join(""));
			assert.ok(await page.evaluate(async () => {
				const { TEAM, hero, team } = await import("/assets/js/world.js"), { formationOf, placeOf } = await import("/assets/js/stage.js");
				return team.slice(0, TEAM).every(m => Math.abs(m.y - placeOf(hero, formationOf(hero)[m.spot]).y) < hero.unit);
			}), `${name} ${typed}: somebody stands in the air`);
			assert.equal(now, letters ?? (await heading(page, "h1")).replaceAll(" ", ""));
			await shot(page, `${name}-${letters ? letters.length : "none"}`);
		}
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	// two who stand on the ground never cover each other, however narrow their side of the stage is
	await run("neighbours", async name => {
		for (const viewport of [{ width: 1024, height: 768 }, { width: 844, height: 390 }]) {
			const { page, wrong, close } = await visit("/it/", { viewport });
			await running(page, COARSE);
			for (const id of ["imagonist", "tannico", "blogo", "good"]) {
				await goTo(page, id);
				await play(page, 14);
				const nearest = await page.evaluate(async () => {
					const { world, team } = await import("/assets/js/world.js"), s = world.active, standing = team.filter(m => m.sec === s && m.st === "free" && m.x > 0 && m.x < s.w).map(m => m.x / s.unit).sort((a, b) => a - b);
					return standing.length < 2 ? null : Math.min(...standing.slice(1).map((x, i) => x - standing[i]));
				});
				assert.ok(nearest > .95, `${name} ${viewport.width} ${id}: ${nearest}`);
			}
			assert.deepEqual(wrong, [], name);
			await close();
		}
		console.log("ok", name);
	});

	await run("hands", async name => {
		const { page, wrong, close } = await visit("/", { viewport: PHONE, hasTouch: true, isMobile: true });
		await running(page);
		await goTo(page, "imagonist");
		await sharp(page, "imagonist");
		assert.equal((await play(page, 34)).missing, 0, name);
		/** The cube nearest to the middle of the object, where it is drawn now: the object turns and leaps. */
		await page.evaluate(async () => { const { world } = await import("/assets/js/world.js"); window.middle = () => {
			const s = world.active, { top } = s.el.getBoundingClientRect(), far = ({ seen: [x, y] }) => Math.hypot(x - s.stage.cx, y - s.floor + s.stage.high / 2);
			const [x, y] = s.cubes.reduce((a, b) => far(b) < far(a) ? b : a).seen;
			return [x, top + y];
		}; });
		const middle = () => page.evaluate(() => window.middle()), at = await middle();
		// a finger that scrolls knocks nothing down, one that taps does
		const finger = await page.context().newCDPSession(page), touch = (type, y) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: y === null ? [] : [{ x: at[0], y }] });
		await touch("touchStart", at[1]);
		for (let i = 1; i <= 8; i++) await touch("touchMove", at[1] - i * 12);
		await touch("touchEnd", null);
		assert.equal((await play(page, .1)).missing, 0, `${name}: scrolling knocked the object down`);
		await goTo(page, "imagonist");
		assert.equal((await play(page, .1)).missing, 0, name);
		await page.touchscreen.tap(...await middle());
		const fallen = async () => (await import("/assets/js/world.js")).world.active.cubes.some(b => b.st === "fall");
		// the browser may take a while to make a click of it
		await page.waitForFunction(fallen, null, { timeout: 20000 }).catch(() => { throw Error(`${name}: a tap did nothing`); });
		// Safari on a phone makes a click only where an element listens, not the window: one that does not bubble must do as well
		assert.equal((await play(page, 34)).missing, 0, name);
		await page.evaluate(async () => {
			// (found and tapped in one breath, before the object moves on)
			const { canvas } = (await import("/assets/js/world.js")).world.active, [clientX, clientY] = window.middle();
			canvas.dispatchEvent(new PointerEvent("pointerdown", { clientX, clientY, bubbles: true }));
			canvas.dispatchEvent(new MouseEvent("click", { clientX, clientY }));
		});
		assert.ok(await page.evaluate(fallen), `${name}: the drawing does not listen to taps itself`);
		// turned on its side, everybody finds a place again
		await page.setViewportSize({ width: PHONE.height, height: PHONE.width });
		await page.evaluate(async () => { (await import("/assets/js/stage.js")).layout(); (await import("/assets/js/crew.js")).resettle(); });
		await goTo(page, "imagonist");
		assert.equal((await play(page, 50)).missing, 0, name);
		const lost = await page.evaluate(async () => {
			const { crewOf, world } = await import("/assets/js/world.js"), s = world.active;
			return crewOf(s).filter(m => m.seat && Math.abs(m.x - m.seat.X) > m.seat.hx || m.x > 0 && m.x < s.w && !m.mark).length;
		});
		assert.equal(lost, 0, `${name}: somebody kept an old place`);
		await shot(page, name);
		assert.ok(await fits(page), `${name}: wider than the window`);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	await run("piles", async name => {
		// a phone is turned upright while everybody is carrying
		const { page, wrong, close } = await visit("/", { viewport: { width: PHONE.height, height: PHONE.width }, hasTouch: true, isMobile: true });
		await running(page, COARSE);
		await goTo(page, "imagonist");
		assert.ok((await play(page, .5)).missing > 0, `${name}: nobody is building any more`);
		await page.setViewportSize(PHONE);
		await page.evaluate(async () => { (await import("/assets/js/stage.js")).layout(); (await import("/assets/js/crew.js")).resettle(); });
		await goTo(page, "imagonist");
		const seen = await page.evaluate(async () => {
			const { crewOf, missing, world } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), s = world.active;
			let lean = 0, high = 0, outside = 0, hidden = 0;
			const half = s.cube;
			for (let i = 0; i < 60 * 20 && missing(s); i++) {
				step(1 / 60);
				for (const m of crewOf(s)) {
					if (m.st === "place" && (m.x < 0 || m.x > s.w)) outside++;
					if (m.st === "place" && m.z < s.stage.z + s.stage.radius) hidden++;
					if (m.st === "haul") for (const { x, hold } of m.has) {
						const row = hold[1] / half / 2;
						high = Math.max(high, row);
						if (row) lean = Math.max(lean, Math.abs(x - m.x - hold[0]) / (row * 2 * half));
					}
				}
			}
			return { lean, high, outside, hidden, missing: missing(s) };
		});
		assert.ok(seen.high >= 1, `${name}: no pile was high enough to tell`);
		assert.ok(seen.lean < .26, `${name}: a pile leans too much (${seen.lean})`);
		assert.equal(seen.outside, 0, `${name}: cubes put in place from outside the window`);
		assert.equal(seen.hidden, 0, `${name}: somebody builds from inside the object`);
		assert.equal(seen.missing, 0, name);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	// nobody waits for the show: the title is there in three seconds, an object in two
	await run("quick", async name => {
		for (const [address, viewport] of [["/", DESKTOP], ["/it/", PHONE], ["/", { width: 834, height: 1112 }], ["/it/", { width: 1024, height: 1366 }], ["/", { width: 1920, height: 1080 }]]) {
			const { page, wrong, close } = await visit(address, { viewport });
			await running(page, COARSE);
			const seconds = await page.evaluate(async () => {
				const { cubesOut, hero, lettersOut, sections, world } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), { cut } = await import("/assets/js/glyphs.js");
				world.paused = true;
				while (!hero.letters.every(l => l.atlas)) { cut(hero); await new Promise(done => setTimeout(done, 20)); }
				const until = (test, from = 0) => { let t = from; while (t < 20 && !test()) { step(1 / 60); t += 1 / 60; } return +t.toFixed(2); };
				const times = { top: until(() => !lettersOut(hero), world.time) };
				for (const s of sections.slice(1)) {
					scrollTo(0, s.el.offsetTop + s.title.offsetTop + s.title.offsetHeight / 2 - innerHeight * .42);
					times[s.id] = until(() => world.active === s && !cubesOut(s));
				}
				return times;
			});
			for (const [id, time] of Object.entries(seconds)) assert.ok(time <= (id === "top" ? 3 : 2), `${name} ${address} ${viewport.width}: ${id} takes too long ${JSON.stringify(seconds)}`);
			assert.deepEqual(wrong, [], name);
			await close();
			console.log("ok", name, address, viewport.width, JSON.stringify(seconds));
		}
	});

	await run("kicks", async name => {
		for (const viewport of [DESKTOP, PHONE]) {
			const { page, wrong, close } = await visit("/", { viewport });
			await running(page, COARSE);
			await goTo(page, "tmw");
			await sharp(page, "tmw");
			assert.equal((await play(page, 34)).missing, 0, name);
			const met = await page.evaluate(async () => {
				const { crewOf, world } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), { SWING, act } = await import("/assets/js/acts.js"), s = world.active, seen = [];
				while (s.act !== null) step(1 / 60);
				act(s);
				for (let before = 0; s.act !== null;) {
					step(1 / 60);
					const m = crewOf(s).find(m => m.kick), t = m?.kick.t || 0;
					// how far the player is from the ball, in workers: aside from its edge, in depth from its middle, and whether it looks that way
					if (before < SWING && t >= SWING) seen.push([Math.abs(m.x - s.pose.origin[0]) - s.stage.half, m.z - s.stage.z].map(v => +(v / s.unit).toFixed(2)).concat(m.yaw * m.kick.way > .8));
					before = t;
				}
				return seen;
			});
			assert.equal(met.length, viewport === PHONE ? 1 : 3, `${name} ${viewport.width}: ${JSON.stringify(met)}`);
			for (const [aside, deep, turned] of met) assert.ok(aside < .3 && Math.abs(deep) < .5 && turned, `${name} ${viewport.width}: a boot misses the ball ${JSON.stringify(met)}`);
			assert.deepEqual(wrong, [], name);
			await close();
		}
		console.log("ok", name);
	});

	await run("seats", async name => {
		const { page, wrong, close } = await visit("/");
		await running(page, COARSE);
		await goTo(page, "imagonist");
		await sharp(page, "imagonist");
		assert.equal((await play(page, 34)).missing, 0, name);
		const seen = await page.evaluate(async () => {
			const { crewOf, missing, world } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js"), { hurt } = await import("/assets/js/letters.js");
			const s = world.active, m = crewOf(s).find(m => m.st === "sit"), letter = m.seat;
			hurt(s, letter);
			let away = false, seconds = 0;
			for (; seconds < 20 && !(letter.st === "set" && m.seat === letter && m.st === "sit"); seconds += 1 / 60) {
				step(1 / 60);
				away ||= m.x < 0 || m.x > s.w;
			}
			return { away, seconds, missing: missing(s) };
		});
		assert.ok(!seen.away, `${name}: whoever sat on a burst letter left the stage`);
		assert.ok(seen.seconds < 20, `${name}: nobody climbed back on the new letter`);
		assert.equal(seen.missing, 0, name);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	await run("impatient", async name => {
		let arrive;
		// the show is late: not even its first file is here
		const { page, wrong, close } = await visit("/", {}, page => page.route("**/main.js", route => new Promise(done => { arrive = () => done(route.continue()); })), "commit");
		// asked before the show has started: the word waits, the page stays
		await page.locator("input").fill("Hi");
		await page.locator("form button").click();
		arrive();
		await running(page, COARSE);
		await sharp(page, "top");
		assert.equal((await play(page, 24)).missing, 0, name);
		assert.equal(await page.evaluate(async () => (await import("/assets/js/world.js")).hero.letters.length), 2, name);
		assert.equal(new URL(page.url()).search, "", name);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});

	await run("lost-card", async name => {
		const { page, wrong, close } = await visit("/");
		await running(page);
		await page.evaluate(async () => {
			const { gl } = await import("/assets/js/gpu.js"), { world } = await import("/assets/js/world.js"), card = gl.getExtension("WEBGL_lose_context");
			const until = async test => { while (!test()) await new Promise(done => setTimeout(done, 50)); };
			card.loseContext();
			await until(() => world.paused);
			card.restoreContext();
			await until(() => !world.paused);
		});
		await sharp(page, "top");
		assert.equal((await play(page, 24)).missing, 0, name);
		await shot(page, name);
		assert.deepEqual(wrong, [], name);
		await close();
		console.log("ok", name);
	});
	assert.ok(ran, `no test is called ${only}`);
});
