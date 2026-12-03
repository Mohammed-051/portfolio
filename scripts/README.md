# scripts/

CI gates, run with `node scripts/<name>.mjs`.

- `check-assets.mjs`: fails if a raster or video file is tracked outside `public/`, or any schematic or fabrication file is tracked.
- `check-bundle.mjs`: bundle budget for the built site (optional dist dir argument).
- `check-release.mjs`: fails on placeholder text or `data-dummy` markers in the built site.
- `check-route.mjs`: asserts the `/work/<slug>` path helpers in `src/rr/route.ts`. It imports the `.ts` file directly, so it needs Node 22.18 or later.
- `check-work-pages.mjs`: checks the four built case-study pages (`dist/work/<slug>/index.html`): head tags, the 1200x630 preview JPEG, script count and CSP hash, gzip size, and that the no-JS text names only its own project (optional dist dir argument).
- `check-secrets.mjs`: fails if a tracked text file looks like a secret. Prints file:line and rule name only.
- `lighthouse-summary.mjs`: after `lhci autorun`, adds the median run's scores and timings to the GitHub job summary and shows each missed Lighthouse target as a warning on the run. Never fails the job. Arguments: the lhci output dir and a label.
- `measure-perf.mjs`: perf measurement, no dependency. Serves a built `dist` (or `--url <origin>` for a live site), drives headless Chrome or Edge over DevTools, and reports bytes before and after the mode pick, three timing, CLS sources, LCP, long tasks, scene-ready and pick-to-intro-out. Usage: `node scripts/measure-perf.mjs --dist dist --scenario all --runs 3 --label inc0`; `--compare a.json b.json` prints deltas; `--assert` exits 1 on zero-count checks; `--chrome <path>` or `CHROME_PATH` picks the browser. Writes `research/phase3/<label>.json`. Local use only, not CI.
