// Goes through the site in a real browser and fails if anything is broken. See tools/browser.js for Playwright.
// SHOTS=/some/directory keeps a picture of every state it looks at.
const assert = require("node:assert/strict");
const { withSite } = require("./browser.js"), { hands } = require("./smoke/hands.js");

withSite(async (browser, origin) => {
	const only = process.argv[2];
	let ran = 0;
	const run = async (name, task) => { if (!only || name.includes(only)) { ran++; await task(name); } };
	for (const part of ["pages", "visitor", "layout", "team"]) await require(`./smoke/${part}.js`)(run, hands(browser, origin));
	assert.ok(ran, `no test is called ${only}`);
});
