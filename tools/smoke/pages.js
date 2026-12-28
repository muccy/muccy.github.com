// Every section in every size and language, and the plain page whenever there can be no show.
const assert = require("node:assert/strict"), path = require("node:path");
const { running } = require("../browser.js");
const { DESKTOP, TABLET, PHONE, SMALL, LARGE, SHOTS } = require("./hands.js");

module.exports = async (run, { visit, shot, fits, play, goTo, sharp, show, allStills, plain, plainNoScript }) => {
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

	await run("fallback-no-module", name => plain(name, "/", {}, page => page.route("**/main.js", route => route.abort())));
	await run("fallback-old-browser", name => plain(name, "/", {}, page => page.route("**/looks.js", route => route.fulfill({ contentType: "text/javascript", body: "throw Error('too old')" }))));
	// a job added without one of its colours
	await run("fallback-no-colour", name => plain(name, "/", {}, page => page.route("**/site.css", async route => {
		const response = await route.fetch();
		await route.fulfill({ response, body: (await response.text()).replace("--bold-letters: #8c0a3a;", "") });
	})));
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
		await page.setViewportSize(PHONE);
		assert.equal(await page.locator("#top").evaluate(el => el.offsetHeight), PHONE.height, `${name}: a page that ends before the window`);
		await page.locator("a[href='/it/']").click();
		assert.equal(await page.evaluate(() => document.documentElement.lang), "it", name);
		await close();
		console.log("ok", name);
	});

	// a CV is printed: two pages, from the show or from the plain page, and nothing drawn on them (only Chromium makes the file)
	if ((process.env.BROWSER || "chromium") === "chromium") for (const javaScriptEnabled of [true, false]) await run(`print-${javaScriptEnabled ? "show" : "plain"}`, async name => {
		const { page, close } = await visit("/it/", { javaScriptEnabled });
		if (javaScriptEnabled) await running(page);
		const pages = (await page.pdf({ format: "A4" })).toString("latin1").match(/\/Type\s*\/Page\b/g).length;
		assert.equal(pages, 2, `${name}: ${pages} pages`);
		await page.emulateMedia({ media: "print" });
		assert.equal(await page.locator(":is(canvas, .still, form, .dock, nav):visible").count(), 0, `${name}: what is only for the screen`);
		assert.equal(await page.locator(":is(h1, h2, h3, .body):visible").count(), await page.locator("h1, h2, h3, .body").count(), `${name}: something is missing`);
		await close();
		console.log("ok", name);
	});
};
