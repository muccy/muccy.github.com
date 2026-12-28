// What the visitor asks for, and where they find themselves afterwards.
const assert = require("node:assert/strict"), http = require("node:http");
const { running } = require("../browser.js");
const { DESKTOP, PHONE, COARSE } = require("./hands.js");

module.exports = async (run, { visit, shot, heading, play, goTo, sharp }) => {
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
			if (stopped) {
				// what was read in the meantime does not make up for it, all together and out of sight, when things move again
				for (const id of ["blogo", "good", "fascino"]) { await goTo(page, id); await play(page, .1); }
				assert.deepEqual(await page.evaluate(async () => (await import("/assets/js/world.js")).sections.filter(s => s.wave).map(s => s.id)), [], `${name}: waves in store`);
			}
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

	// a network that never answers: the browser goes there by itself, and shows that it is on its way
	await run("language-lost", async name => {
		const { page, close } = await visit("/");
		await running(page);
		const kinds = [];
		await page.route(url => url.pathname === "/it/", async route => {
			kinds.push(route.request().resourceType());
			if (kinds.length > 1) await route.continue();
		});
		await page.evaluate(() => document.querySelector(".buttons .language").click());
		await page.waitForFunction(() => document.documentElement.lang === "it", null, { timeout: 60000 });
		assert.deepEqual(kinds, ["fetch", "document"], name);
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
};
