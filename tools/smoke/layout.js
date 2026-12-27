// What stands where, however large the window and the letters are, and how the drawing keeps up.
const assert = require("node:assert/strict");
const { running } = require("../browser.js");
const { DESKTOP, PHONE, SMALL, COARSE } = require("./hands.js");

module.exports = async (run, { browser, origin, visit, shot, fits, play, sharp }) => {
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
};
