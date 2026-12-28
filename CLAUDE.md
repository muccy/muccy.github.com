# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Static personal portfolio for Marco Muccinelli (hands-on Tech Lead, iOS and Flutter), served by GitHub Pages at www.muccy.it, in English (`/`) and Italian (`/it/`). Hand-built: no template, no framework, no libraries, no external requests at runtime.

Fifteen workers build the first title and a cube object for every section, and every title again when it is knocked down ("the show", words in CONTEXT.md). The show only decorates: every page is complete, readable by robots and good-looking without scripts, without WebGL2 and with reduced motion.

## Architecture

- **src/page.html**, **src/buttons.html**: the page template, `{{key}}` placeholders. `data-t` marks what changes with the language: the show swaps those elements, in page order, with the other page's
- **src/copy.json**: every visible string, per language (`en`, `it`); both languages must have the same keys. `|` breaks a title in lines; `say_*` is what the show says while it runs
- **src/jobs.json**: one section per job, newest first; its years decide which looks it goes through, `stage` where its object stands on wide screens when that is not the right of the title: `left` of it, or in the `middle`, under it, with the stage as wide as the page; `lines_wide` and `lines_narrow` break its title otherwise on wide screens and on phones
- **src/sources.json**: the source of every copy key and job (CONTEXT.md and ADR-0001, then Profile.pdf)
- **tools/build.py**: renders `index.html`, `it/index.html` and `docs/redesign/claims.md`; refuses a missing source or a forbidden term (confidential client names, the title omitted by ADR-0001, social-card meta)
- **assets/css/site.css**: the only stylesheet, hand-written. The colours of a section, for every look it goes through, live only here (`--glass` and `--glass-end` are the two ends of a title's colour today); the materials, the red gloss of 2008 included, are in `shaders.js`. `.js` rules are for the show, `html:not(.js)` rules for the plain page
- **assets/js/**: native modules, no bundler. `main.js` starts and gives the plain page back on any error or when `pace.js` finds the machine hopeless. State in `world.js`, places in `stage.js`, one instant in `show.js` (`letters.js`, `cubes.js`, `crew.js` do the moving; `acts.js` what an object does once built), one picture in `paint.js` (`gpu.js`, `shaders.js`, `glyphs.js`), the visitor in `hands.js`, `language.js`, `sound.js`. The pause button is the visitor's own reduced motion: `calm` in `util.js`, changed by `freeze` and `thaw` in `show.js`, kept for the visit in `sessionStorage`
- **404.html**: written by hand, both languages in one page, no show; its still, the lead alone, is drawn with the others
- **assets/img/**: the stills of the plain page, drawn by `tools/stills.js` with the show's own code
- **assets/fonts/**: Roboto Flex (OFL), a variable cut for the text and some widths of its black for the titles (the two narrowest, for phones, a little lighter so that their holes stay open), Latin-1 only
- **assets/sounds/**: CC0 recordings, loaded only when the visitor turns the sound on
- **robots.txt, sitemap.xml, humans.txt, ai.txt, CNAME**: keep in step with the pages

## Development Workflow

1. Edit `src/`, `assets/css/site.css` or `assets/js/`
2. Run `python3 tools/build.py` and commit the generated files with the sources
3. `python3 tools/build.py --check` fails when a committed page is stale
4. `NODE_PATH=<node_modules with playwright> node tools/smoke.js [part of a test's name]` (the tests are in `tools/smoke/`) goes through every section, size, language and fallback in Chromium; `SHOTS=<directory>` keeps the pictures, `BROWSER=webkit` or `firefox` tries another browser, one test at a time: drawing in software they are slow, and a test that lets the show run may be given the plain page by `pace.js`
5. A new job in `src/jobs.json` (with its `stage`, if that is not the right) needs, under the same id: its source in `src/sources.json`, its colours in `site.css`, its object in `things.js` (`THINGS`, `TURNED`), its act in `acts.js`, who stays there in `crew.js` (`SCENES`; in the `middle` it takes `pitch` or `row`), then its still. Without them the whole show gives way to the plain page. No object may take more than two seconds to build, nor the first title more than three (`quick` in `tools/smoke/team.js`)
6. After changing an object in `things.js`: `node tools/stills.js`, then the build. After changing light, colours (`site.css` included) or the team: `node tools/stills.js --check` (some minutes without a graphics card) tells which stills no longer match the show, and so what else has changed with them

The build needs the list of forbidden terms, which is confidential and never committed: `info/forbidden-terms` in the git directory (`git rev-parse --git-common-dir`), shared by all worktrees. On another machine copy it from there; `new_term()` in `tools/build.py` makes the lines of a new entry, and `python3 tools/test_build.py` proves with invented terms that the search finds them.

Look at the site through a web server (`python3 -m http.server`): addresses start with `/` and modules do not load from files.

`now` in `src/jobs.json` and the date in the sitemap, `humans.txt` and `ai.txt` are updated with each content change.

Never edit `index.html`, `it/index.html` or `docs/redesign/claims.md` by hand. Never add a fact that is not in `src/sources.json`'s sources.

### Deployment
GitHub Pages serves master as committed: no build runs on the server.

## Branch Strategy
- **master**: Production branch (deployed to GitHub Pages)
- **develop**: Development branch for staging changes


## Agent skills

### Issue tracker

Issues and PRDs are tracked as GitHub issues (`gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context (one CONTEXT.md + docs/adr/ at root). See `docs/agents/domain.md`.
