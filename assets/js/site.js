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

	// Timeline: rows below the fold ink in, left to right, as each one scrolls into view
	const rows = [...document.querySelectorAll(".chart .row")];
	if (rows.length && !calm.matches && "IntersectionObserver" in window) {
		// Watch each row's bars, not the row: on phones the bars sit under the text
		const bars = (row) => row.querySelector(".row-track");
		const waiting = rows.filter((row) => bars(row).getBoundingClientRect().top > innerHeight);
		const ink = (row) => row.classList.remove("row-pending");
		const observer = new IntersectionObserver((entries) => {
			for (const entry of entries) {
				if (entry.isIntersecting) { ink(entry.target.closest(".row")); observer.unobserve(entry.target); }
			}
		}, { rootMargin: "0px 0px -15% 0px" });
		for (const row of waiting) { row.classList.add("row-pending"); observer.observe(bars(row)); }
		addEventListener("beforeprint", () => waiting.forEach(ink));
	}

	// Timeline: a ruler follows the pointer across the tracks and reads the year
	const chart = document.querySelector(".chart");
	const track = chart?.querySelector(".row-track");
	const ruler = chart?.querySelector(".ruler");
	const wide = matchMedia("(min-width: 1025px) and (hover: hover) and (pointer: fine)");
	if (track && ruler) {
		const from = Number(chart.dataset.from);
		const to = Number(chart.dataset.to);
		const label = ruler.querySelector(".ruler-year");
		const hide = () => { ruler.hidden = true; };
		chart.addEventListener("pointermove", (event) => {
			if (!wide.matches || event.pointerType !== "mouse") return;
			const box = track.getBoundingClientRect();
			const share = (event.clientX - box.left) / box.width;
			if (share < 0 || share > 1) { hide(); return; }
			const chartBox = chart.getBoundingClientRect();
			ruler.style.setProperty("--rx", `${event.clientX - chartBox.left}px`);
			ruler.style.setProperty("--ry", `${event.clientY - chartBox.top}px`);
			ruler.classList.toggle("ruler-flip", share > 0.85);
			label.textContent = Math.floor(from + share * (to - from));
			ruler.hidden = false;
		});
		chart.addEventListener("pointerleave", hide);
		addEventListener("scroll", hide, { passive: true });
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
