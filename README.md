# www.muccy.it

The CV of Marco Muccinelli, hands-on Tech Lead on iOS and Flutter, in [English](https://www.muccy.it/) and [Italian](https://www.muccy.it/it/).

Fifteen workers and their lead build the first title and an object for each section, and build again whatever is knocked down. They are drawn by one WebGL2 program written for this page: no libraries, no trackers, no requests to anybody else. Without scripts, without WebGL2 or with reduced motion it is still a complete page.

- **Look at it:** `python3 -m http.server`, then <http://localhost:8000>
- **Change it:** edit `src/`, `assets/css/site.css` or `assets/js/`, then run `python3 tools/build.py` and commit what it writes. It needs a list of confidential terms that is not in the repository, so only the owner can run it
- **Test it:** `NODE_PATH=<node_modules with playwright 1.49.1> node tools/smoke.js`, in Chromium, or with `BROWSER=webkit` or `BROWSER=firefox` in front (Firefox needs a screen: `xvfb-run -a` where there is none)

How the code is organised is in [CLAUDE.md](CLAUDE.md), the words it uses in [CONTEXT.md](CONTEXT.md), and the source of every claim in [docs/redesign/claims.md](docs/redesign/claims.md).
The typeface is Roboto Flex ([OFL](assets/fonts/OFL.txt)); the sounds are [CC0 recordings](assets/sounds/SOURCES.txt).
