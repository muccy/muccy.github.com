// The objects, their acts, and the team.
const assert = require("node:assert/strict");
const { running } = require("../browser.js");
const { DESKTOP, PHONE, COARSE } = require("./hands.js");

module.exports = async (run, { visit, shot, fits, heading, play, goTo, sharp }) => {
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

	// whoever cheers for an object is whole and has room, also at the edge of the window
	await run("cheer", async name => {
		for (const viewport of [DESKTOP, PHONE]) {
			const { page, wrong, close } = await visit("/", { viewport });
			await running(page, COARSE);
			for (const id of ["imagonist", "tannico", "good"]) {
				await goTo(page, id);
				await sharp(page, id);
				const crowd = await page.evaluate(async () => {
					const { world, team } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js");
					world.paused = true;
					for (let i = 0; i < 60 * 40 && !(world.active.party > 0); i++) step(1 / 60);
					while (world.active.party > .5) step(1 / 60);
					const s = world.active;
					return { unit: s.unit, w: s.w, xs: team.filter(m => m.sec === s && !m.seat && m.x > -s.unit * .7 && m.x < s.w + s.unit * .7).map(m => m.x).sort((a, b) => a - b) };
				});
				assert.ok(crowd.xs.length > 1, `${name} ${id}: nobody cheers`);
				assert.ok(crowd.xs[0] > crowd.unit * .5 && crowd.xs.at(-1) < crowd.w - crowd.unit * .5, `${name} ${id} ${viewport.width}: cut by the edge ${JSON.stringify(crowd)}`);
				assert.ok(crowd.xs.every((x, i) => !i || x - crowd.xs[i - 1] > crowd.unit * .8), `${name} ${id} ${viewport.width}: a huddle ${JSON.stringify(crowd)}`);
			}
			assert.deepEqual(wrong, [], name);
			await close();
		}
		console.log("ok", name);
	});
};
