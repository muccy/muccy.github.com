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

	// Timeline: on wide screens the chart stays put while a playhead draws it from 2008 to today
	const section = document.querySelector("#timeline");
	const chart = section?.querySelector(".chart");
	const wide = matchMedia("(min-width: 1025px)");
	if (chart && !calm.matches) {
		const from = Number(chart.dataset.from);
		const to = Number(chart.dataset.to);
		const now = Number(chart.dataset.now);
		const nowLabel = chart.querySelector(".tick-now").textContent;
		const run = section.querySelector(".stage-run");
		const track = chart.querySelector(".row-track");
		const rows = [...chart.querySelectorAll(".row")].map((row) => ({
			row,
			start: Number(row.dataset.start),
			spans: [...row.querySelectorAll(".span")].map((span) => ({
				span,
				from: parseFloat(span.style.getPropertyValue("--from")),
				to: parseFloat(span.style.getPropertyValue("--to")),
			})),
		}));
		const head = document.createElement("div");
		head.className = "playhead";
		head.setAttribute("aria-hidden", "true");
		head.innerHTML = '<span class="playhead-year"></span>';
		chart.append(head);

		const draw = (year) => {
			const at = ((year - from) / (to - from)) * 100;
			head.style.left = `${track.offsetLeft + (at / 100) * track.offsetWidth}px`;
			const done = year >= now - 0.01;
			head.firstChild.textContent = done ? nowLabel : Math.floor(year);
			head.classList.toggle("playhead-end", at > 95);
			for (const { row, start, spans } of rows) {
				row.classList.toggle("row-waiting", start > year);
				for (const { span, from: left, to: right } of spans) {
					const shown = Math.min(100, Math.max(0, ((at - left) / (right - left)) * 100));
					span.style.setProperty("--show", `${shown}%`);
				}
			}
		};
		const reset = () => {
			section.classList.remove("is-drawing");
			head.hidden = true;
			for (const { row, spans } of rows) {
				row.classList.remove("row-waiting");
				for (const { span } of spans) span.style.removeProperty("--show");
			}
		};
		let frame = 0;
		const follow = () => {
			frame = 0;
			const bar = parseFloat(getComputedStyle(root).getPropertyValue("--bar-height")) || 0;
			const box = run.getBoundingClientRect();
			const travel = box.height - (innerHeight - bar);
			const progress = Math.min(1, Math.max(0, (bar - box.top) / travel));
			draw(from + progress * (now - from));
		};
		const onScroll = () => { frame ||= requestAnimationFrame(follow); };
		const setup = () => {
			if (wide.matches) {
				section.classList.add("is-drawing");
				head.hidden = false;
				addEventListener("scroll", onScroll, { passive: true });
				addEventListener("resize", onScroll);
				follow();
			} else {
				removeEventListener("scroll", onScroll);
				removeEventListener("resize", onScroll);
				reset();
			}
		};
		wide.addEventListener?.("change", setup);
		addEventListener("beforeprint", reset);
		addEventListener("afterprint", setup);
		setup();
	}

	// Contact: copy the address in one click
	const copy = document.querySelector(".contact-copy");
	if (copy && navigator.clipboard) {
		const status = copy.nextElementSibling;
		const idle = copy.textContent;
		copy.addEventListener("click", async () => {
			try {
				await navigator.clipboard.writeText(copy.dataset.address);
				copy.textContent = status.textContent = copy.dataset.done;
				setTimeout(() => { copy.textContent = idle; status.textContent = ""; }, 2000);
			} catch {
				// Copy refused: select the address so the visitor can copy it by hand
				getSelection().selectAllChildren(document.querySelector(".contact-mail"));
			}
		});
		copy.parentElement.hidden = false;
	}
})();
