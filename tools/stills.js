// Draws the images of the page without scripts (assets/img/*.webp) with the show's own code.
// Run it after changing an object in assets/js/things.js, then tools/build.py. With --check it writes nothing, and fails when an image
// is no longer what the show draws: a change of light or colour that nobody meant shows here (on the machine that drew them; another browser may draw them a little differently).
// See tools/browser.js for Playwright.
const fs = require("node:fs"), path = require("node:path");
const { ROOT, running, withSite } = require("./browser.js");

const CHECK = process.argv.includes("--check");

/** In the page: each section's object, or the team, with its shadow, cut out of its background. */
async function shoot() {
	const { gl, canvas } = await import("/assets/js/gpu.js"), { compose } = await import("/assets/js/paint.js"), { sections, team, world } = await import("/assets/js/world.js"), { step } = await import("/assets/js/show.js");
	const MARGIN = 4, images = {};
	// the same pose every time, so that a picture changes only when what it shows does: everybody looks at the reader, and has stopped turning
	world.paused = true;
	for (const m of team) Object.assign(m, { bored: Infinity, gaze: null });
	for (let i = 0; i < 300; i++) step(1 / 60);
	world.time = 0;
	const draw = (s, name, density) => {
		// the card's canvas has no transparency: the same picture on black and on white tells how much shows through
		const [w, h] = compose(s, density, { bare: true }), [black, white] = [0, 1].map(shade => {
			gl.clearColor(shade, shade, shade, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			compose(s, density, { bare: true });
			const pixels = new Uint8Array(w * h * 4);
			gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
			return pixels;
		});
		const cutout = new ImageData(w, h);
		let left = w, right = 0, top = h, bottom = 0;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4, alpha = 255 - (white[i + 1] - black[i + 1]);
			if (alpha < 3) continue;
			for (let c = 0; c < 3; c++) cutout.data[o + c] = black[i + c] * 255 / alpha;
			cutout.data[o + 3] = alpha;
			left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
		}
		const sheet = document.createElement("canvas");
		sheet.width = right - left + 1 + 2 * MARGIN;
		sheet.height = bottom - top + 1 + 2 * MARGIN;
		sheet.getContext("2d").putImageData(cutout, MARGIN - left, MARGIN - top);
		images[name] = sheet.toDataURL("image/webp", .86);
	};
	// on the wide stages the object is smaller, and its image has to be as good as the others
	for (const s of sections) draw(s, s.id, s.staging === "middle" ? 3 : 2);
	// where there is no page nothing has been built, and only the lead is there to say so (404.html)
	for (const m of team) if (!m.lead) m.sec = null;
	draw(sections[0], "lead", 4);
	return images;
}

withSite(async (browser, origin) => {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
	page.on("pageerror", error => { throw error; });
	await page.goto(origin);
	await running(page);
	for (const [id, url] of Object.entries(await page.evaluate(shoot))) {
		const data = Buffer.from(url.split(",")[1], "base64"), file = path.join(ROOT, "assets/img", `${id}.webp`);
		if (!CHECK) fs.writeFileSync(file, data);
		else if (!data.equals(fs.readFileSync(file))) { process.exitCode = 1; console.log("not what the show draws:", id); continue; }
		console.log(id, data.length);
	}
});
