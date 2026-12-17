# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Static personal portfolio for Marco Muccinelli (hands-on Tech Lead, iOS and Flutter), served by GitHub Pages at www.muccy.it, in English (`/`) and Italian (`/it/`). Hand-built: no template, no framework, no external requests at runtime. JavaScript (`assets/js/site.js`) only enhances: every page is complete without it and with reduced motion.

## Architecture

- **src/page.html**: the page template, `{{key}}` placeholders
- **src/copy.json**: every visible string, per language (`en`, `it`); both languages must have the same keys
- **src/timeline.json**: the 2008–2027 work chart, one row per organisation, newest first
- **src/sources.json**: the source of every copy key and timeline row (CONTEXT.md and ADR-0001, then Profile.pdf)
- **tools/build.py**: renders `index.html`, `it/index.html` and `docs/redesign/claims.md`; refuses a missing source or a forbidden term (confidential client names, the title omitted by ADR-0001, social-card meta)
- **assets/css/site.css**: the only stylesheet, hand-written (no Sass)
- **assets/js/site.js**: optional enhancements (theme switch, a playhead that draws the timeline as it scrolls on wide screens, copy email); a one-line inline script in the head applies a saved theme before paint
- **assets/fonts/**: Instrument Sans (display and interface) and Newsreader (reading text), variable, self-hosted (OFL)
- **robots.txt, sitemap.xml, humans.txt, ai.txt, CNAME**: keep in step with the pages

## Development Workflow

1. Edit `src/` or `assets/css/site.css`
2. Run `python3 tools/build.py` and commit the generated files with the sources
3. `python3 tools/build.py --check` fails when a committed page is stale

The "today" end of the timeline (`now` in `src/timeline.json`, which also gives the axis label and the © year) and the sitemap `lastmod` are dated: update them with each content change, and move `range.to` past `now` when the year turns (the build refuses otherwise).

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
