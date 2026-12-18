// www.muccy.it: optional enhancements. The page is complete without this file.
(() => {
	const root = document.documentElement;
	const calm = matchMedia("(prefers-reduced-motion: reduce)");
	const systemDark = matchMedia("(prefers-color-scheme: dark)");

	// Theme: follows the system until the visitor picks the other one, then remembers it
	const toggle = document.querySelector(".bar-theme");
	const store = {
		get() { try { return localStorage.getItem("theme"); } catch { return null; } },
		set(value) { try { value ? localStorage.setItem("theme", value) : localStorage.removeItem("theme"); } catch { /* storage blocked: this visit only */ } },
	};
	const isDark = () => (root.dataset.theme || (systemDark.matches ? "dark" : "light")) === "dark";
	const syncTheme = () => {
		toggle.setAttribute("aria-pressed", String(isDark()));
		const paper = getComputedStyle(root).getPropertyValue("--paper").trim();
		for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = paper;
	};
	const setTheme = (next) => {
		const system = systemDark.matches ? "dark" : "light";
		// Picking what the system already says returns control to the system
		if (next === system) delete root.dataset.theme; else root.dataset.theme = next;
		store.set(next === system ? null : next);
		syncTheme();
	};
	if (toggle) {
		toggle.addEventListener("click", () => {
			const next = isDark() ? "light" : "dark";
			if (document.startViewTransition && !calm.matches) document.startViewTransition(() => setTheme(next));
			else setTheme(next);
		});
		systemDark.addEventListener?.("change", syncTheme);
		syncTheme();
		toggle.hidden = false;
	}

	// Timeline: on wide screens, when the whole chart fits, it stays put while a playhead draws it to today
	const section = document.querySelector("#timeline");
	const chart = section?.querySelector(".chart");
	const wide = matchMedia("(min-width: 1025px)");
	if (chart) {
		const from = Number(chart.dataset.from);
		const to = Number(chart.dataset.to);
		const now = Number(chart.dataset.now);
		const run = section.querySelector(".stage-run");
		const stage = section.querySelector(".stage");
		const stageHead = section.querySelector(".stage-head");
		const track = chart.querySelector(".row-track");
		const axis = chart.querySelector(".chart-axis");
		const rows = [...chart.querySelectorAll(".row")].map((row) => ({
			start: Number(row.dataset.start),
			spans: [...row.querySelectorAll(".span")].map((span) => ({
				span,
				from: parseFloat(span.style.getPropertyValue("--from")),
				to: parseFloat(span.style.getPropertyValue("--to")),
			})),
		}));
		// The run starts with the first work, not at the left edge of the axis
		const first = Math.min(...rows.map((r) => r.start));
		const head = document.createElement("div");
		head.className = "playhead";
		head.setAttribute("aria-hidden", "true");
		head.hidden = true;
		head.innerHTML = '<span class="playhead-year"></span>';
		chart.append(head);

		const label = head.firstChild;
		const widths = new Map();
		let box = { left: 0, width: 0 };
		const measure = () => {
			box = { left: track.offsetLeft, width: track.offsetWidth };
			head.style.bottom = `${axis.offsetHeight}px`;
		};
		const draw = (year) => {
			const at = ((year - from) / (to - from)) * 100;
			// From the current year on the flag gives way to the axis's own "today": the current year
			// is never shown as a figure, and only one "today" is on screen. "Today" lights up when the
			// line reaches it, with the bars
			const late = Math.floor(year) >= Math.floor(now);
			const x = box.left + (at / 100) * box.width;
			head.style.left = `${x}px`;
			// (a jump straight into the current year leaves the last year before it on the fading flag)
			const text = String(Math.min(Math.floor(year), Math.floor(now) - 1));
			if (label.textContent !== text) label.textContent = text;
			if (!widths.has(text)) widths.set(text, label.offsetWidth);
			// The label slides to stay inside the chart's right edge rather than jumping
			const half = widths.get(text) / 2;
			const shift = Math.min(-half, box.left + box.width - x - 2 * half + 1);
			label.style.setProperty("--label-shift", `${shift}px`);
			head.classList.toggle("playhead-late", late);
			head.classList.toggle("playhead-end", now - year < 1e-6);
			for (const { spans } of rows) {
				for (const { span, from: left, to: right } of spans) {
					const shown = Math.min(100, Math.max(0, ((at - left) / (right - left)) * 100));
					span.style.setProperty("--show", `${shown}%`);
				}
			}
		};
		let frame = 0;
		// Where the run's top is when drawing starts, and the scroll that draws it
		let start = 0;
		let length = 1;
		const follow = () => {
			frame = 0;
			const progress = Math.min(1, Math.max(0, (start - run.getBoundingClientRect().top) / length));
			draw(first + progress * (now - first));
		};
		const onScroll = () => { frame ||= requestAnimationFrame(follow); };
		const stop = () => {
			removeEventListener("scroll", onScroll);
			// A frame already asked for would draw the chart half again
			cancelAnimationFrame(frame);
			frame = 0;
			section.classList.remove("is-drawing");
			section.style.removeProperty("--stage-top");
			section.style.removeProperty("--lift-gap");
			section.style.removeProperty("--tag-room");
			section.classList.remove("stage-lifted");
			head.hidden = true;
			head.classList.remove("playhead-late", "playhead-end");
			run.style.removeProperty("height");
			for (const { spans } of rows) {
				for (const { span } of spans) span.style.removeProperty("--show");
			}
		};
		const setup = () => {
			// (the label's size can change with the window)
			widths.clear();
			// Phones and reduced motion never pin: no layout work on their frequent resizes
			if (!wide.matches || calm.matches) {
				stop();
				return;
			}
			const bar = parseFloat(getComputedStyle(root).getPropertyValue("--bar-height")) || 0;
			section.classList.add("is-drawing");
			// Measured with the pinned title: a lifted one is larger and would keep the stage lifted
			section.classList.remove("stage-lifted");
			const room = innerHeight - bar;
			// Room for the playhead's label above the chart, measured at its current size
			head.hidden = false;
			label.textContent ||= String(Math.floor(first));
			const tag = Math.max(48, label.offsetHeight + 24);
			section.style.setProperty("--tag-room", `${tag}px`);
			const chartHeight = chart.offsetHeight;
			// A pinned chart taller than the window would draw its oldest rows off screen;
			// when the title doesn't fit too, it slides out above the window and the chart stays
			const lifted = stageHead.offsetHeight + chartHeight + tag + 24 > room;
			// The chart needs room for the label (16px more under the bar when lifted) and the stage's
			// bottom padding (24px). On a window far taller than the chart (a rotated monitor), the
			// static chart reads better
			const fits = chartHeight + tag + (lifted ? 40 : 24) <= room && chartHeight + 72 >= 0.45 * room;
			section.classList.toggle("stage-lifted", lifted);
			// What stays pinned sits in the middle of the room left under the bar, but never lower
			// than where the chapter opens (its head room), so pinning starts as the chapter arrives
			const spare = (used) => Math.max(0, (room - used) / 2);
			const headRoom = parseFloat(getComputedStyle(section).paddingTop) || 0;
			// When lifted, the title stays wholly above the window and the space goes over the chart
			const top = lifted ? -stageHead.offsetHeight : bar + Math.min(spare(stage.offsetHeight), headRoom);
			section.style.setProperty("--stage-top", `${top}px`);
			section.style.setProperty("--lift-gap", `${lifted ? spare(chartHeight + tag + 40) : 0}px`);
			if (fits) {
				// Drawing starts as the stage pins (a chapter link lands there, at 2008) and takes
				// 90% of a window; today arrives at 90% of that, so it is seen before the stage lets go
				const scrub = 0.9 * innerHeight;
				start = top;
				length = 0.9 * scrub;
				run.style.height = `${stage.offsetHeight + scrub}px`;
				addEventListener("scroll", onScroll, { passive: true });
				measure();
				follow();
			} else {
				stop();
			}
		};
		let sizing = 0;
		addEventListener("resize", () => { sizing ||= requestAnimationFrame(() => { sizing = 0; setup(); }); });
		wide.addEventListener?.("change", setup);
		calm.addEventListener?.("change", setup);
		addEventListener("beforeprint", stop);
		addEventListener("afterprint", setup);
		setup();
		// Measured again once the face has arrived: the fallback sets the rows shorter
		document.fonts?.ready.then(setup);
	}

	// Language: the other page has the same chapters, so the switch opens the one being read
	// (the last whose top has passed the upper third of the window, or the last at the page's end;
	// none on the hero)
	const chapters = [...document.querySelectorAll("main > section[id]")];
	document.querySelector(".bar-lang")?.addEventListener("click", (event) => {
		const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
		const here = atEnd ? chapters.at(-1) : chapters.filter((chapter) => chapter.getBoundingClientRect().top <= innerHeight / 3).pop();
		event.currentTarget.hash = here ? here.id : "";
	});

	// Contact: copy the address in one click
	const copy = document.querySelector(".contact-copy");
	if (copy && navigator.clipboard) {
		const status = copy.nextElementSibling;
		const idle = copy.textContent;
		// The name stays put for screen readers: the status line alone announces the copy
		copy.setAttribute("aria-label", idle);
		let reset = 0;
		copy.addEventListener("click", async () => {
			try {
				await navigator.clipboard.writeText(copy.dataset.address);
				copy.textContent = status.textContent = copy.dataset.done;
				clearTimeout(reset);
				reset = setTimeout(() => { copy.textContent = idle; status.textContent = ""; }, 2000);
			} catch {
				// Copy refused: select the address so the visitor can copy it by hand
				getSelection().selectAllChildren(document.querySelector(".contact-mail"));
			}
		});
		copy.parentElement.hidden = false;
	}
})();
