// www.muccy.it: optional enhancements. The page is complete without this file.
(() => {
	const root = document.documentElement;
	const calm = matchMedia("(prefers-reduced-motion: reduce)");
	const systemDark = matchMedia("(prefers-color-scheme: dark)");

	// Theme: follows the system until the visitor picks one, then remembers it
	const toggle = document.querySelector(".bar-theme");
	const store = {
		get() { try { return localStorage.getItem("theme"); } catch { return null; } },
		set(value) { try { localStorage.setItem("theme", value); } catch { /* private mode */ } },
	};
	const isDark = () => (root.dataset.theme || (systemDark.matches ? "dark" : "light")) === "dark";
	const syncTheme = () => {
		toggle.setAttribute("aria-pressed", String(isDark()));
		const paper = getComputedStyle(root).getPropertyValue("--paper").trim();
		for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = paper;
	};
	if (toggle) {
		toggle.hidden = false;
		syncTheme();
		systemDark.addEventListener("change", () => { if (!store.get()) syncTheme(); });
		toggle.addEventListener("click", () => {
			const next = isDark() ? "light" : "dark";
			if (!calm.matches) {
				root.classList.add("theme-shift");
				setTimeout(() => root.classList.remove("theme-shift"), 400);
			}
			root.dataset.theme = next;
			store.set(next);
			syncTheme();
		});
	}

	// Timeline: bars below the fold draw in, left to right, when the chart comes into view
	const chart = document.querySelector(".chart");
	if (chart && !calm.matches && "IntersectionObserver" in window
		&& chart.getBoundingClientRect().top > innerHeight) {
		chart.classList.add("chart-pending");
		const draw = () => chart.classList.remove("chart-pending");
		new IntersectionObserver((entries, observer) => {
			if (entries.some((entry) => entry.isIntersecting)) { draw(); observer.disconnect(); }
		}, { rootMargin: "0px 0px -15% 0px" }).observe(chart);
		addEventListener("beforeprint", draw);
	}

	// Timeline: a spec-blue ruler follows the pointer across the tracks and reads the year
	const track = chart?.querySelector(".row-track");
	const ruler = chart?.querySelector(".ruler");
	const wide = matchMedia("(min-width: 1025px) and (hover: hover) and (pointer: fine)");
	if (track && ruler) {
		const from = Number(chart.dataset.from);
		const to = Number(chart.dataset.to);
		const label = ruler.querySelector(".ruler-year");
		chart.addEventListener("pointermove", (event) => {
			if (!wide.matches) return;
			const box = track.getBoundingClientRect();
			const share = (event.clientX - box.left) / box.width;
			if (share < 0 || share > 1) { ruler.hidden = true; return; }
			const chartBox = chart.getBoundingClientRect();
			ruler.style.setProperty("--rx", `${event.clientX - chartBox.left}px`);
			ruler.style.setProperty("--ry", `${event.clientY - chartBox.top}px`);
			label.textContent = Math.floor(from + share * (to - from));
			ruler.hidden = false;
		});
		chart.addEventListener("pointerleave", () => { ruler.hidden = true; });
	}

	// Contact: copy the address in one click
	const copy = document.querySelector(".contact-copy");
	if (copy && navigator.clipboard) {
		copy.closest("li").hidden = false;
		const idle = copy.textContent;
		copy.addEventListener("click", async () => {
			try {
				await navigator.clipboard.writeText(copy.dataset.address);
				copy.textContent = copy.dataset.done;
				setTimeout(() => { copy.textContent = idle; }, 2000);
			} catch { location.href = `mailto:${copy.dataset.address}`; }
		});
	}
})();
