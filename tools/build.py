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
# first 16 hex digits of the SHA-256 of their lower-case words (tags and attributes
# included, entities decoded): this file is served
# publicly too, so it must not spell them out.
FORBIDDEN_DIGESTS = {
    "eefa3980fdf345e9", "c2843de2b71b80ef", "d1f03877336b009a",
    "3799c47387895e74", "5dac3bca4d4803f4",
    # the same names written without the space
    "c0711608bf823626", "9bb47f594c5b5009", "7aa764d77ff4ffec",
    # one brand's long form
    "6e6abd00733d5b74",
}
# Social cards were removed on purpose (commit 6c85059).
SOCIAL_META = re.compile(r"""(property|name)\s*=\s*["']?(og|twitter):""", re.I)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def require(condition, message):
    """A guard that holds under python -O too, unlike assert."""
    if not condition:
        sys.exit(message)


def assert_publishable(name, page):
    raw = html.unescape(page).lower()
    # As written (attributes count), with tags as spaces and with tags removed (markup can
    # split a name, even inside a word); runs of single letters are read as one word (initials)
    for text in (raw, re.sub(r"<[^>]*>", " ", raw), re.sub(r"<[^>]*>", "", raw)):
        words = re.findall(r"[a-z]+", text)
        words += [re.sub(r"\W", "", run) for run in re.findall(r"\b[a-z](?:\W{1,2}[a-z]\b)+", text)]
        for i, word in enumerate(words):
            pair = words[i:i + 2]
            for phrase in {word, " ".join(pair), "".join(pair)}:
                for form in {phrase, phrase.removesuffix("s")}:
                    require(digest(form) not in FORBIDDEN_DIGESTS, f"{name}: forbidden term at word {i}")
    require(not SOCIAL_META.search(page), f"{name}: social-card meta")


# Copy that lands in attributes stays plain text; everything else is typeset.
ATTRIBUTE_KEYS = {
    "lang", "path", "other_lang_path", "other_lang_code", "title",
    "meta_description", "nav_label", "jsonld_description", "theme_label", "copy_done",
    "index_label",
}


def typeset(text, lang):
    """Escape for HTML and keep lines from ending badly: hyphenated words, year
    ranges and the title "Tech Lead" stay whole, a figure stays with what it counts, and short
    function words (EN "I", "the", "to"…; IT "il", "nel", one-letter words…) and a
    sentence's short first word stay with the word after them. Where no rule
    fits, the copy in src/ carries a hand-placed no-break space (U+00A0)."""
    text = html.escape(text)
    text = re.sub(r"(?<![\w-])(\w+(?:-\w+)+)(?![\w-])", r'<span class="nb">\1</span>', text)
    # A year range never breaks at its dash ("2005–2009"; a timeline row's "2021–today" is
    # kept whole with the rest of its part by render_timeline)
    text = re.sub(r"\b(\d{4}–\d{4})\b", r'<span class="nb">\1</span>', text)
    # A figure stays with the word it counts ("15 people", "20+ brands")
    text = re.sub(r"(?<![\w–])(\d{1,3}\+?) (?=\w|<)","\\1\u00a0", text)
    # Names and titles stay whole (a company name may break like any phrase)
    text = re.sub(r"\b(Tech Lead|Marco Muccinelli)\b",
                  lambda m: f'<span class="nb">{m.group(1)}</span>', text)
    # ...and a short function word stays with the word after it, so no line ends on "the" or "il"
    if lang == "en":
        # ("I" stays with the verb after it)
        text = re.sub(r"(?<=\s)I (?=\w)", "I\u00a0", text)
        text = re.sub(r"(?<![^\s\u00a0])(the|to|in|a|of) (?=\w|<)", "\\1\u00a0", text)
    if lang == "it":
        text = re.sub(r"(?<![^\s\u00a0])(il|nel|la|della|al|gli|le|lo|un|una|in) (?=\w|<)", "\\1\u00a0", text)
        # ("di", "su" and "dal" only before a figure or a platform: "di 15 persone", "su iOS", "dal 2008")
        text = re.sub(r"(?<![^\s\u00a0])(di|su|dal) (?=\d|iOS\b)", "\\1\u00a0", text)
        # (and a one-letter word always: a stranded "e" is worse than a short block)
        text = re.sub(r"(?<=\s)([ieaèo]) ", "\\1\u00a0", text)
    # A sentence never ends a line on its first short word ("…sostengono. Mi")
    text = re.sub(r"(?<=[.:;] )(\w{1,2}) ", "\\1\u00a0", text)
    return text


def pick(value, lang):
    """A copy value is either shared by every language or a {lang: text} map."""
    return value[lang] if isinstance(value, dict) else value


def render_timeline(timeline, copy, lang):
    start, end = timeline["range"]["from"], timeline["range"]["to"]
    require(start < timeline["now"] < end, "move range.to past now")
    for year in timeline["gridlines"]:
        require(start < year < timeline["now"], f"gridline {year} outside {start}..now (the first year has its own)")

    def pct(at):
        require(start <= at <= end, f"{at} outside {start}..{end}")
        return f"{(at - start) / (end - start) * 100:.3f}%"

    def text(value):
        return typeset(pick(value, lang), lang)

    def meta(row):
        # Each comma-separated part (a title, a date) stays whole; lines break between parts
        parts = f"{text(row['role'])}, {text(row['label'])}".split(", ")
        # (what the typesetting already kept whole inside a part is unwrapped, so no span nests)
        inner = re.compile(r'<span class="nb">([^<]*)</span>')
        return ", ".join('<span class="nb">' + inner.sub(r"\1", part) + "</span>" for part in parts)

    ticks = f'<span class="tick tick-start">{start}</span>'
    last = timeline["gridlines"][-1]
    ticks += "".join(
        f'<span class="tick{" tick-last" if y == last else ""}" style="--x:{pct(y)}">{y}</span>'
        for y in timeline["gridlines"]
    )
    ticks += f'<span class="tick tick-now" style="--x:{pct(timeline["now"])}">{text(copy["axis_now"])}</span>'

    # Hairlines at the axis's first year and each gridline year, drawn behind every row's bars
    def gridlines(years):
        return ", ".join(f"linear-gradient(var(--grid), var(--grid)) {pct(y)} 0 / 1px 100% no-repeat" for y in years)

    rows = []
    for row in timeline["rows"]:
        # A current role's bar runs to today: moving "now" must move it too
        require(not row.get("current") or row["spans"][-1][1] == timeline["now"],
                f"{row['id']}: a current role must end at now ({timeline['now']})")
        bars = "".join(
            f'<span class="span" style="--from:{pct(s)};--to:{pct(e)}"></span>' for s, e in row["spans"]
        )
        rows.append(
            f'<li class="row" data-start="{row["spans"][0][0]}">'
            f'<div class="row-text">'
            f'<h3 class="row-org">{text(row["org"])}</h3>'
            f'<p class="row-meta">{meta(row)}</p>'
            f"</div>"
            f'<div class="row-track" aria-hidden="true">{bars}</div>'
            f"</li>"
        )
    return (
        f'<div class="chart" data-from="{start}" data-to="{end}" data-now="{timeline["now"]}" style="--gridlines:{gridlines([start] + timeline["gridlines"])}">'
        f'<ol class="chart-rows" role="list">{"".join(rows)}</ol>'
        f'<div class="chart-axis" aria-hidden="true"><span class="axis-track">{ticks}</span></div>'
        f"</div>"
    )


def render_timeline_notes(timeline, copy, lang):
    """The longer story of some rows, kept out of the chart so it fits one screen."""
    notes = "".join(
        f'<li><p class="note-org">{typeset(row["org"], lang)}</p><p>{typeset(pick(row["note"], lang), lang)}</p></li>'
        for row in timeline["rows"] if row["note"]
    )
    return f'<ul class="notes" role="list" aria-label="{html.escape(copy["notes_label"])}">{notes}</ul>'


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
            "https://medium.com/@muccy",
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
    values = {
        k: html.escape(v) if k in ATTRIBUTE_KEYS else typeset(v, lang)
        for k, v in copy.items()
    }
    values["timeline"] = render_timeline(timeline, copy, lang)
    values["timeline_notes"] = render_timeline_notes(timeline, copy, lang)
    values["jsonld"] = render_jsonld(copy)
    missing = set(PLACEHOLDER.findall(template)) - values.keys()
    require(not missing, f"{lang}: no copy for {sorted(missing)}")
    return PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def cell(text):
    # (plain spaces: the copy's hand-placed no-break spaces would defeat a search of the map)
    return text.replace("|", "\\|").replace("\n", " ").replace("\u00a0", " ")


def render_claims(copies, timeline, sources):
    missing = (copies["en"].keys() - sources["copy"].keys()) | (
        {r["id"] for r in timeline["rows"]} - sources["timeline"].keys()
    )
    require(not missing, f"no source for {sorted(missing)}")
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
        require(key in copies["en"], f"source for unknown key {key}")
        if source == "ui":
            source = "Interface text"
        en, it = (copies[lang][key] for lang in ("en", "it"))
        lines.append(f"| `{key}` | {cell(en)} | {cell(it)} | {cell(source)} |")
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
    require(copies["en"].keys() == copies["it"].keys(), "EN and IT copy keys differ")
    files = {OUTPUT[lang]: render(lang, template, copies[lang], timeline) for lang in OUTPUT}
    files[CLAIMS] = render_claims(copies, timeline, sources)
    for out, text in files.items():
        assert_publishable(out.name, text)
    for name in ("humans.txt", "ai.txt", "robots.txt", "sitemap.xml",
                 "src/copy.json", "src/timeline.json", "src/sources.json",
                 "assets/css/site.css", "assets/js/site.js"):
        assert_publishable(name, (ROOT / name).read_text())
    # The dated files move together (CLAUDE.md: update them with each content change)
    dates = {name: set(re.findall(r"\d{4}-\d{2}-\d{2}", (ROOT / name).read_text()))
             for name in ("sitemap.xml", "humans.txt", "ai.txt")}
    require(all(len(found) == 1 for found in dates.values()) and len(set().union(*dates.values())) == 1,
            f"sitemap, humans.txt and ai.txt need one and the same date: {dates}")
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
