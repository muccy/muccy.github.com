#!/usr/bin/env python3
"""Render the static pages of www.muccy.it from src/.

Run locally and commit the output: GitHub Pages serves the files as they are,
with no build on the server. Usage: python3 tools/build.py [--check]
--check exits non-zero when a committed file differs from a fresh render.
"""
import functools
import hashlib
import html
import json
import re
import subprocess
import sys
import unicodedata
from itertools import groupby
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
OUTPUT = {"en": ROOT / "index.html", "it": ROOT / "it" / "index.html"}
CLAIMS = ROOT / "docs" / "redesign" / "claims.md"
# The year of the first app interface the show knows how to draw (assets/js/looks.js)
FIRST_LOOK = 2008
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")

# The confidential end clients (CONTEXT.md) and the omitted title (ADR-0001), one per line as the
# first 16 hex digits of the SHA-256 of their lower-case words. Names can be guessed from their
# digests, so the list stays out of the repository, in the git directory that all worktrees share.
FORBIDDEN_TERMS = "info/forbidden-terms"
# These two say which title is omitted, and why.
ABOUT_THE_TITLE = ("CONTEXT.md", "docs/adr/0001-")
TITLE = {"5dac3bca4d4803f4", "7aa764d77ff4ffec"}
# Social cards were removed on purpose (commit 6c85059).
SOCIAL_META = re.compile(r"""(property|name)\s*=\s*["']?(og|twitter):""", re.I)


# A term is at most this many words
LONGEST_TERM = 4


@functools.cache
def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def plain(text):
    """Lower case and without accents, as terms are written and pages are searched."""
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))


def new_term(text):
    """The lines to add to the list of forbidden terms: the term as it is written, and as one word."""
    words = re.findall(r"[a-z0-9]+", plain(text))
    require(1 <= len(words) <= LONGEST_TERM, f"a term is made of one to {LONGEST_TERM} words, of letters and figures")
    return {digest(" ".join(words)), digest("".join(words))}


def require(condition, message):
    """A guard that holds under python -O too, unlike assert."""
    if not condition:
        sys.exit(message)


@functools.cache
def forbidden_digests():
    folder = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
                            cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    path = Path(folder) / FORBIDDEN_TERMS
    digests = set(path.read_text().split()) if path.exists() else set()
    require(digests, f"{path} is missing: without it nobody checks for confidential names (see CLAUDE.md)")
    return digests


def assert_publishable(name, page):
    allowed = TITLE if name.startswith(ABOUT_THE_TITLE) else set()
    forbidden = forbidden_digests() - allowed
    raw = plain(html.unescape(f"{name}\n{page}"))
    # As written (attributes count), with tags as spaces and with tags removed (markup can
    # split a name, even inside a word); runs of single letters are read as one word (initials)
    for text in (raw, re.sub(r"<[^>]*>", " ", raw), re.sub(r"<[^>]*>", "", raw)):
        initials = [re.sub(r"\W", "", run) for run in re.findall(r"\b[a-z](?:\W{1,2}[a-z]\b)+", text)]
        # a figure can be part of a term, or just stand against it
        for words in (re.findall(r"[a-z]+", text) + initials, re.findall(r"[a-z0-9]+", text)):
            for i in range(len(words)):
                for n in range(1, LONGEST_TERM + 1):
                    for phrase in (" ".join(words[i:i + n]), "".join(words[i:i + n])):
                        require(forbidden.isdisjoint({digest(phrase), digest(phrase.removesuffix("s"))}), f"{name}: forbidden term at word {i}")
    require(not SOCIAL_META.search(page), f"{name}: social-card meta")


# Copy that lands in attributes stays plain text; everything else is typeset.
ATTRIBUTE_KEYS = {
    "lang", "path", "other_lang_path", "other_lang_code", "other_lang_name", "title",
    "meta_description", "nav_label", "word_label", "word_hint", "sound_label",
    "hero_line1", "hero_line2", "say_sound_off", "say_motion_off",
}


MONTHS = ("January|February|March|April|May|June|July|August|September|October|November|December|"
          "gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre")


def typeset(text, lang):
    """Escape for HTML and keep lines from ending badly: hyphenated words, year
    ranges and titles such as "Tech Lead" stay whole, a figure stays with what it counts, and short
    function words (EN "I", "the", "to"…; IT "il", "nel", one-letter words…) and a
    sentence's short first word stay with the word after them. Where no rule
    fits, the copy in src/ carries a hand-placed no-break space (U+00A0)."""
    text = html.escape(text)
    text = re.sub(r"(?<![\w-])(\w+(?:-\w+)+)(?![\w-])", r'<span class="nb">\1</span>', text)
    # A year range never breaks at its dash ("2005–2009", "2021–today")
    text = re.sub(r"\b(\d{4}–(?:\d{4}|today|oggi))\b", r'<span class="nb">\1</span>', text)
    # A figure stays with the word it counts ("15 people", "20+ brands"), unless that is a long compound
    text = re.sub(r"(?<![\w–])(\d{1,3}\+?) (?=\w)","\\1\u00a0", text)
    # A month stays with its year
    text = re.sub(rf"\b({MONTHS}) (?=\d{{4}})", "\\1\u00a0", text, flags=re.I)
    # Names, titles and terms stay whole (a company name may break like any phrase)
    text = re.sub(r"\b(Tech Lead|code review|Frontend Tech Leader|Head of iOS Development|Marco Muccinelli)\b",
                  lambda m: f'<span class="nb">{m.group(1)}</span>', text)
    # ...and a short function word stays with the word after it, so no line ends on "the" or "il"
    if lang == "en":
        # ("I" stays with the verb after it)
        text = re.sub(r"(?<=\s)I (?=\w)", "I\u00a0", text)
        # (a long compound stays with its figure where a line is long enough: site.css)
        text = re.sub(r'(\d+\+ <span class="nb">[^<]+</span>)', r'<span class="near">\1</span>', text)
        text = re.sub(r"(?<![^\s\u00a0])(the|to|in|as|an|a|of) (?=\w|<)", "\\1\u00a0", text)
    if lang == "it":
        text = re.sub(r"(?<![^\s\u00a0])(il|nel|la|della|al|gli|le|lo|un|una|in) (?=\w|<)", "\\1\u00a0", text)
        # ("di", "su" and "dal" only before a figure or a platform: "di 15 persone", "su iOS", "dal 2008")
        text = re.sub(r"(?<![^\s\u00a0])(di|su|dal) (?=\d|iOS\b)", "\\1\u00a0", text)
        # (and a one-letter word always: a stranded "e" is worse than a short block)
        text = re.sub(r"(?<=\s)([ieaèo]) ", "\\1\u00a0", text)
        # (the other prepositions where a line is long enough: site.css)
        text = re.sub(r"(?<![^\s\u00a0])((?:di|da|dal|su|per|ne) [\w’]+)(?![\w’])", r'<span class="near">\1</span>', text)
    # A sentence never ends a line on its first short word ("…sostengono. Mi")
    text = re.sub(r"(?<=[.:;] )(\w{1,2}) ", "\\1\u00a0", text)
    # A paragraph never ends on a line with one short word
    text = re.sub(r" (?=[^\s<>]{1,10}$)", "\u00a0", text)
    return " ".join(loosened(chunk) for chunk in text.split(" "))


def loosened(chunk, longest=18):
    """Rules that meet can glue half a line together, and leave a gap before it: such a chunk breaks again after its longest word."""
    words = chunk.split("\u00a0")
    if len(chunk) <= longest or len(words) < 3 or "<" in chunk:
        return chunk
    at = max(range(len(words) - 1), key=lambda i: len(words[i])) + 1
    return "\u00a0".join(words[:at]) + " " + "\u00a0".join(words[at:])


def pick(value, lang):
    """A copy value is either shared by every language or a {lang: text} map."""
    return value[lang] if isinstance(value, dict) else value


def role(value, lang):
    """A role, with the parts of it that are the same in English marked as English, to be read out as such."""
    if lang == "en":
        return typeset(pick(value, lang), lang)
    shared = set(re.split(r"(?<=[:,]) ", pick(value, "en")))
    runs = [(english, " ".join(parts)) for english, parts in groupby(re.split(r"(?<=[:,]) ", pick(value, lang)), shared.__contains__)]
    # (two characters that no text has stand for the markup until the rest is typeset)
    text = typeset(" ".join(f"\ue000{words}\ue001" if english else words for english, words in runs), lang)
    return text.replace("\ue000", '<span lang="en">').replace("\ue001", "</span>")


def title_lines(lines):
    """A display title: one block per line, with a space between two lines unless they are one word."""
    return "".join(f"<span>{html.escape(line)}</span>" for line in lines)


def spaced(name, lines):
    """The lines as text that still reads as the name when the markup is stripped."""
    require(name in ("".join(lines), " ".join(lines)), f"{name}: its lines say something else")
    return lines if name == "".join(lines) else [line + " " for line in lines[:-1]] + lines[-1:]


def heading(key, lines, narrow=None, wide=None):
    """An h2 that the show redraws; data-narrow is how it breaks on a phone, data-wide on a wide screen, when that differs."""
    attribute = "".join(f' data-{name}="{html.escape("|".join(other))}"' for name, other in (("narrow", narrow), ("wide", wide)) if other)
    # one word on two lines is still one word to who listens
    if len(lines) > 1 and not lines[0].endswith(" "):
        attribute += f' aria-label="{html.escape("".join(lines))}"'
    return f'<h2 data-t="{key}"{attribute}>{title_lines(lines)}</h2>'


def render_jobs(work, lang):
    now = work["now"]
    sections = []
    for job in work["jobs"]:
        def text(value):
            return typeset(pick(value, lang), lang)
        name, end = job["org"], now if job["to"] == "now" else job["to"]
        require(FIRST_LOOK <= job["from"] < end <= now, f"{job['id']}: {job['from']}..{end} outside {FIRST_LOOK}..now")
        narrow, wide = job.get("lines_narrow"), job.get("lines_wide")
        for other in filter(None, (narrow, wide)):
            spaced(name, other)
        # where the object stands on wide screens, when that is not the right (assets/js/world.js)
        require(job.get("stage", "left") in ("left", "middle"), f"{job['id']}: the object of a job stands on the right, or with \"stage\" on the \"left\" or in the \"middle\"")
        stage = f' data-stage="{job["stage"]}"' if "stage" in job else ""
        earlier = f' <small>{role(job["earlier"], lang)}</small>' if "earlier" in job else ""
        story = "".join(f"<p>{typeset(p, lang)}</p>" for p in job["story"][lang])
        sections.append(
            f'<section class="job" id="{job["id"]}" data-from="{job["from"]}" data-to="{end}"{stage}>\n'
            f'{heading(job["id"], spaced(name, job["lines"]), narrow, wide)}\n'
            f"{still(job['id'])}\n"
            f'<div class="body"><div class="role" data-t="{job["id"]}_role"><h3>{role(job["role"], lang)}</h3> <small>{text(job["when"])}</small>{earlier}</div>\n'
            f'<div class="story" data-t="{job["id"]}_story">{story}</div></div>\n</section>'
        )
    return "\n\n".join(sections)


def still(name):
    """The section's object as an image, for browsers that run no scripts or cannot draw the show."""
    # the first one is in view at once
    lazy = "" if name == "top" else ' loading="lazy"'
    return f'<noscript><img class="still" src="/assets/img/{name}.webp" alt=""{image_size(ROOT / "assets/img" / (name + ".webp"))}{lazy}></noscript>'


def image_size(path):
    """Width and height of a WebP with transparency (VP8X), so the page never moves while it loads."""
    head = path.read_bytes()[:30]
    require(head[12:16] == b"VP8X", f"{path.name}: expected a WebP with transparency")
    width, height = (int.from_bytes(head[i:i + 3], "little") + 1 for i in (24, 27))
    return f' width="{width}" height="{height}"'


def render_jsonld(copy, work):
    person = {
        "@context": "https://schema.org",
        "@type": "Person",
        # the same on both pages: one person, described twice
        "@id": "https://www.muccy.it/#person",
        "name": "Marco Muccinelli",
        "jobTitle": "Tech Lead",
        "description": copy["jsonld_description"],
        "url": "https://www.muccy.it/",
        "email": "muccymac@gmail.com",
        "worksFor": [{"@type": "Organization", "name": job["org"]} for job in work["jobs"] if job["to"] == "now"],
        "address": {"@type": "PostalAddress", "addressLocality": copy["place"].split(",")[0], "addressCountry": "IT"},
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


def assert_same_breakpoints():
    """The show and the stylesheet lay the page out together, so they have to change at the same widths."""
    script, css = (ROOT / "assets/js/util.js").read_text(), (ROOT / "assets/css/site.css").read_text()
    conditions = re.findall(r'matchMedia\("(.*?width.*?)"\)', script) + [f"screen and (min-width: {width}px)" for width in re.findall(r"CENTRED = (\d+)", script)]
    require(len(conditions) == 4, "util.js: expected three layouts and the width of CENTRED")
    for condition in conditions:
        require(f"@media {condition} {{" in css, f"site.css has no layout for {condition}, util.js has")


def render(lang, template, copy, work):
    values = {
        k: html.escape(v) if k in ATTRIBUTE_KEYS else typeset(v, lang)
        for k, v in copy.items()
    }
    for name in ("good", "background", "contact"):
        lines = copy[f"{name}_title"].split("|")
        narrow = copy.get(f"{name}_title_narrow")
        values[f"{name}_title"] = heading(name, spaced(" ".join(lines), lines), narrow and narrow.split("|"))
    for name in ("top", "good", "background", "contact"):
        values[f"{name}_still"] = still(name)
    values["jobs"] = render_jobs(work, lang)
    # What the show says while it runs, for assets/js/say.js
    values["say"] = json.dumps({k.removeprefix("say_"): v for k, v in copy.items() if k.startswith("say_")},
                               ensure_ascii=False).replace("</", "<\\/")
    # The plain page asks for none of the show's code
    values["modules"] = json.dumps([f"/{path.relative_to(ROOT)}" for path in sorted((ROOT / "assets/js").glob("*.js"))])
    # The show waits for every width of the titles; the plain page needs only the one the template asks for
    values["title_fonts"] = json.dumps([f"/{path.relative_to(ROOT)}" for path in sorted((ROOT / "assets/fonts").glob("roboto-flex-black-*.woff2"))
                                        if path.stem != "roboto-flex-black-80"])
    values["jsonld"] = render_jsonld(copy, work)
    values["now"] = str(work["now"])
    template = template.replace("{{buttons}}", (SRC / "buttons.html").read_text().rstrip())
    missing = set(PLACEHOLDER.findall(template)) - values.keys()
    require(not missing, f"{lang}: no copy for {sorted(missing)}")
    return PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def cell(text):
    # (plain spaces: the copy's hand-placed no-break spaces would defeat a search of the map)
    return text.replace("|", "\\|").replace("\n", " ").replace("\u00a0", " ")


def render_claims(copies, work, sources):
    missing = (copies["en"].keys() - sources["copy"].keys()) | (
        {job["id"] for job in work["jobs"]} - sources["jobs"].keys()
    )
    require(not missing, f"no source for {sorted(missing)}")
    lines = [
        "# Claims",
        "",
        "Every sentence on www.muccy.it and its source. Generated by `tools/build.py` from",
        "`src/copy.json`, `src/jobs.json` and `src/sources.json`: edit those, not this file.",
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
    lines += ["", "## Jobs", "", "| Job | English | Italiano | Source |", "| --- | --- | --- | --- |"]
    for job in work["jobs"]:
        def text(lang):
            return " ".join([f"{job['org']}; {pick(job['role'], lang)}; {pick(job['when'], lang)}.",
                             *([pick(job["earlier"], lang) + "."] if "earlier" in job else []), *job["story"][lang]])
        lines.append(f"| `{job['id']}` | {cell(text('en'))} | {cell(text('it'))} | {cell(sources['jobs'][job['id']])} |")
    lines += ["", "## Fixed in the template", "", "| Text | Source |", "| --- | --- |"]
    lines += [f"| {cell(k)} | {cell(v)} |" for k, v in sources["template"].items()]
    return "\n".join(lines) + "\n"


def main():
    check = "--check" in sys.argv[1:]
    template = (SRC / "page.html").read_text()
    copies = json.loads((SRC / "copy.json").read_text())
    work = json.loads((SRC / "jobs.json").read_text())
    sources = json.loads((SRC / "sources.json").read_text())
    require(copies["en"].keys() == copies["it"].keys(), "EN and IT copy keys differ")
    assert_same_breakpoints()
    files = {OUTPUT[lang]: render(lang, template, copies[lang], work) for lang in OUTPUT}
    files[CLAIMS] = render_claims(copies, work, sources)
    for out, text in files.items():
        assert_publishable(out.name, text)
    # GitHub Pages serves the whole repository, notes and tools included
    generated = {str(out.relative_to(ROOT)) for out in files}
    listed = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                            cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\0")
    for name in filter(None, listed):
        path = ROOT / name
        if name not in generated and path.is_file():
            data = path.read_bytes()
            # of a picture, a font or a sound at least the name is read
            assert_publishable(name, "" if b"\0" in data else data.decode())
    # The dated files move together (CLAUDE.md: update them with each content change)
    dates = {name: set(re.findall(r"\d{4}-\d{2}-\d{2}", (ROOT / name).read_text()))
             for name in ("sitemap.xml", "humans.txt", "ai.txt")}
    require(all(len(found) == 1 for found in dates.values()) and len(set().union(*dates.values())) == 1,
            f"sitemap, humans.txt and ai.txt need one and the same date: {dates}")
    # written by hand, unlike the other pages
    require(f'class="still lead" src="/assets/img/lead.webp" alt=""{image_size(ROOT / "assets/img/lead.webp")}' in (ROOT / "404.html").read_text(), "404.html: the still has another size now")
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
