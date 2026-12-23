// For the tools that need a browser: serves the site as GitHub Pages does and opens it in Chromium.
// Playwright is not part of the site; tell Node where it is: NODE_PATH=/somewhere/node_modules node tools/smoke.js
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { chromium } = require("playwright");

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
			response.writeHead(error ? 404 : 200, { "content-type": TYPES[path.extname(file)] || "text/plain" });
			response.end(error ? "" : data);
		});
	});
	await new Promise(done => server.listen(0, "127.0.0.1", done));
	return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Runs a task with a browser that draws in software, so it works without a graphics card. */
async function withSite(task) {
	const site = await serve();
	const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
	try { return await task(browser, site.origin); } finally { await browser.close(); site.close(); }
}

/** Resolves once the pen has finished and the show has begun. */
const running = page => page.evaluate(async () => {
	const { world } = await import("/assets/js/world.js");
	while (world.time < .1) await new Promise(done => setTimeout(done, 100));
});

module.exports = { ROOT, running, withSite };
