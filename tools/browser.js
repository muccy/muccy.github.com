// For the tools that need a browser: serves the site as GitHub Pages does and opens it in Chromium, or in the browser named by
// BROWSER=firefox or BROWSER=webkit; Firefox draws only on a screen (xvfb-run -a where there is none).
// Playwright is not part of the site; tell Node where it is: NODE_PATH=/somewhere/node_modules node tools/smoke.js
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const playwright = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const TYPES = {
	".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
	".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".wav": "audio/wav",
};

async function serve() {
	const server = http.createServer((request, response) => {
		let file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)));
		if (file.endsWith(path.sep)) file += "index.html";
		fs.readFile(file, (error, data) => {
			if (error) { file = path.join(ROOT, "404.html"); data = fs.readFileSync(file); }
			response.writeHead(error ? 404 : 200, { "content-type": TYPES[path.extname(file)] || "text/plain" });
			response.end(data);
		});
	});
	await new Promise(done => server.listen(0, "127.0.0.1", done));
	return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Each browser drawing in software, so it works without a graphics card. */
const BROWSERS = {
	chromium: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
	firefox: { headless: false, firefoxUserPrefs: { "webgl.force-enabled": true }, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1" } },
	webkit: {},
};
async function withSite(task) {
	const site = await serve(), name = process.env.BROWSER || "chromium";
	const browser = await playwright[name].launch(BROWSERS[name]);
	try { return await task(browser, site.origin); } finally { await browser.close(); site.close(); }
}

/** Resolves once the pen has finished and the show has begun; from then on nobody gives it up because the machine is slow. Coarse pictures are enough, and much quicker, where only places and times are measured. */
const running = (page, quality = 1) => page.evaluate(async quality => {
	const { world } = await import("/assets/js/world.js"), { forget } = await import("/assets/js/pace.js");
	// drawing in software, the first picture can take longer than a reader would wait, and so can the next ones
	world.patience = Infinity;
	const keep = () => { forget(); world.quality = quality; };
	keep();
	setInterval(keep, 200);
	while (world.time < .1) {
		if (!document.documentElement.classList.contains("js")) throw Error("the page has gone back to its plain self");
		await new Promise(done => setTimeout(done, 100));
	}
}, quality);

module.exports = { ROOT, running, withSite };
