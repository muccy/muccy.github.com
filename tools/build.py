#!/usr/bin/env python3
"""Render the static pages of www.muccy.it from src/.

Run locally and commit the output: GitHub Pages serves the files as they are,
with no build on the server. Usage: python3 tools/build.py [--check]
--check exits non-zero when a committed file differs from a fresh render.
"""
import hashlib
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
OUTPUT = {"en": ROOT / "index.html", "it": ROOT / "it" / "index.html"}
CLAIMS = ROOT / "docs" / "redesign" / "claims.md"
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")

# The confidential end clients (CONTEXT.md) and the omitted title (ADR-0001), as the
# first 16 hex digits of the SHA-256 of their lower-case words: this file is served
# publicly too, so it must not spell them out.
FORBIDDEN_DIGESTS = {
    "eefa3980fdf345e9", "c2843de2b71b80ef", "d1f03877336b009a",
    "3799c47387895e74", "5dac3bca4d4803f4",
}
# Social cards were removed on purpose (commit 6c85059).
SOCIAL_META = re.compile(r'(property|name)="(og|twitter):')


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def assert_publishable(name, page):
    words = re.findall(r"[a-z]+", page.lower())
    for n in (1, 2):
        for i in range(len(words) - n + 1):
            phrase = " ".join(words[i:i + n])
            assert digest(phrase) not in FORBIDDEN_DIGESTS, f"{name}: forbidden term at word {i}"
    assert not SOCIAL_META.search(page), f"{name}: social-card meta"


def pick(value, lang):
    """A copy value is either shared by every language or a {lang: text} map."""
    return value[lang] if isinstance(value, dict) else value


def render_timeline(timeline, copy, lang):
    start, end = timeline["range"]["from"], timeline["range"]["to"]
    assert start < timeline["now"] < end, "move range.to past now"

    def pct(at):
        assert start <= at <= end, f"{at} outside {start}..{end}"
        return f"{(at - start) / (end - start) * 100:.3f}%"

    esc = html.escape
    grid = "".join(f"--g{i}:{pct(y)};" for i, y in enumerate(timeline["gridlines"], 1))
    ticks = "".join(f'<span class="tick" style="--x:{pct(y)}">{y}</span>' for y in timeline["gridlines"])
    ticks += f'<span class="tick tick-now" style="--x:{pct(timeline["now"])}">{esc(copy["timeline_now"])}</span>'

    rows, notes = [], []
    for row in timeline["rows"]:
        current = " row-current" if row.get("current") else ""
        bars = "".join(
            f'<span class="span" style="--from:{pct(s)};--to:{pct(e)}"></span>' for s, e in row["spans"]
        )
        dates = esc(pick(row["label"], lang))
        rows.append(
            f'<li class="row{current}">'
            f'<span class="row-org">{esc(row["org"])}</span>'
            f'<span class="row-dates">{dates}</span>'
            f'<span class="row-track">{bars}</span>'
            f"</li>"
        )
        note = f'<p class="note-text">{esc(pick(row["note"], lang))}</p>' if row["note"] else ""
        notes.append(
            f'<li class="note">'
            f'<h3 class="note-org">{esc(row["org"])}</h3>'
            f'<p class="note-role">{esc(pick(row["role"], lang))}</p>'
            f'<p class="note-dates">{dates}</p>'
            f"{note}</li>"
        )
    # The chart repeats the notes as a picture, so assistive tech reads the notes only.
    return (
        f'<div class="chart" style="--now:{pct(timeline["now"])};{grid}" aria-hidden="true">'
        f'<ol class="chart-rows">{"".join(rows)}</ol>'
        f'<div class="chart-axis"><span class="axis-track">{ticks}</span></div>'
        f"</div>"
        f'<ol class="notes">{"".join(notes)}</ol>'
    )


def render_jsonld(copy):
    person = {
        "@context": "https://schema.org",
        "@type": "Person",
        "name": "Marco Muccinelli",
        "jobTitle": "Tech Lead",
        "description": copy["jsonld_description"],
        "url": "https://www.muccy.it" + copy["path"],
        "email": "muccymac@gmail.com",
        "sameAs": [
            "https://www.linkedin.com/in/muccy/",
            "https://muccy.medium.com",
            "https://github.com/muccy",
        ],
        "knowsAbout": [
            "Flutter", "Dart", "iOS Development", "Swift", "Objective-C",
            "Mobile Architecture", "Technical Leadership", "REST APIs",
            "Cross-platform Development",
        ],
        "knowsLanguage": ["it", "en", "fr"],
        "alumniOf": {"@type": "EducationalOrganization", "name": "Politecnico di Milano"},
    }
    return json.dumps(person, ensure_ascii=False, indent=2).replace("</", "<\\/")


def render(lang, template, copy, timeline):
    values = {k: html.escape(v) for k, v in copy.items()}
    values["timeline"] = render_timeline(timeline, copy, lang)
    values["jsonld"] = render_jsonld(copy)
    missing = set(PLACEHOLDER.findall(template)) - values.keys()
    assert not missing, f"{lang}: no copy for {sorted(missing)}"
    return PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def cell(text):
    return text.replace("|", "\\|").replace("\n", " ")


def render_claims(copies, timeline, sources):
    missing = (copies["en"].keys() - sources["copy"].keys()) | (
        {r["id"] for r in timeline["rows"]} - sources["timeline"].keys()
    )
    assert not missing, f"no source for {sorted(missing)}"
    lines = [
        "# Claims",
        "",
        "Every sentence on www.muccy.it and its source. Generated by `tools/build.py` from",
        "`src/copy.json`, `src/timeline.json` and `src/sources.json`: edit those, not this file.",
        "",
        sources["_legend"],
        "",
        "## Page copy",
        "",
        "| Key | English | Italiano | Source |",
        "| --- | --- | --- | --- |",
    ]
    for key, source in sources["copy"].items():
        assert key in copies["en"], f"source for unknown key {key}"
        if source == "ui":
            source = "Interface text"
        lines.append(f"| `{key}` | {cell(copies['en'][key])} | {cell(copies['it'][key])} | {cell(source)} |")
    lines += ["", "## Timeline", "", "| Row | English | Italiano | Source |", "| --- | --- | --- | --- |"]
    for row in timeline["rows"]:
        def text(lang):
            parts = [row["org"], pick(row["role"], lang), pick(row["label"], lang)]
            if row["note"]:
                parts.append(pick(row["note"], lang))
            return "; ".join(parts)
        lines.append(f"| `{row['id']}` | {cell(text('en'))} | {cell(text('it'))} | {cell(sources['timeline'][row['id']])} |")
    lines += ["", "## Fixed in the template", "", "| Text | Source |", "| --- | --- |"]
    lines += [f"| {cell(k)} | {cell(v)} |" for k, v in sources["template"].items()]
    return "\n".join(lines) + "\n"


def main():
    check = "--check" in sys.argv[1:]
    template = (SRC / "page.html").read_text()
    copies = json.loads((SRC / "copy.json").read_text())
    timeline = json.loads((SRC / "timeline.json").read_text())
    sources = json.loads((SRC / "sources.json").read_text())
    assert copies["en"].keys() == copies["it"].keys(), "EN and IT copy keys differ"
    files = {OUTPUT[lang]: render(lang, template, copies[lang], timeline) for lang in OUTPUT}
    files[CLAIMS] = render_claims(copies, timeline, sources)
    for out, text in files.items():
        assert_publishable(out.name, text)
    for name in ("humans.txt", "ai.txt", "robots.txt", "sitemap.xml"):
        assert_publishable(name, (ROOT / name).read_text())
    stale = []
    for out, text in files.items():
        if check:
            if not out.exists() or out.read_text() != text:
                stale.append(str(out.relative_to(ROOT)))
        else:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(text)
    if stale:
        sys.exit(f"stale, run tools/build.py: {', '.join(stale)}")


if __name__ == "__main__":
    main()
