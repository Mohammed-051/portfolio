# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Privacy and cookies page (`/privacy/`) and Terms of use page (`/terms/`), linked from the footer and the no-JS page. They are static HTML with their own stylesheet, so the Content-Security-Policy is unchanged. The site sets no cookies, so there is no consent banner; the privacy page lists the four browser storage entries, Vercel Speed Insights and Vercel hosting.

- `sitemap.xml` listing the home, privacy and terms pages, referenced from `robots.txt`, and a canonical link on the home page.
- `twitter:description` and `twitter:image` tags, so shares on X no longer rely on the Open Graph fallback.
- Structured data (JSON-LD) on the home page: a Person (name, location, university, skills, GitHub, LinkedIn and ArtStation) and the WebSite. It is built from `src/lib/site.ts` at build time. The CSP hash guard and the bundle check skip it, since browsers never run it; the bundle check makes sure it parses and stays under 2 KB.
- A 404 page in the site's style, with links home and to the privacy and terms pages, in place of Vercel's plain "NOT_FOUND" text.
- The release check now also lists every project missing a board image (`hero.webp`, `01.webp` to `03.webp`).
- Work leads with four case studies: Glitched Server, SMART-LIFE INCLUSION, KrishiNexus OS and Climate Controller, with larger titles. The other twelve projects follow under an "Archive" label as a text list of number, title, kind and year; each row unfolds its overview, facts and repository link, and has no board. Project numbers follow the new order (W.01 to W.16).
- The 3D desk holds only the four case studies, each card showing its cover image above the title. Covers load one at a time when the browser is idle, so a card shows its title first. In Raster the cover is drawn as a halftone. Below 900 px the desk cards are not built; phones get four cover cards and the archive on a paper sheet.
- Each case study has its own address: `/work/glitched-server`, `/work/smart-life`, `/work/krishinexus` and `/work/climate-controller`. The build writes a static page for each with its own title, description, canonical link and a 1200x630 preview image (`public/images/projects/<slug>/og.jpg`, committed by hand), so a link shared on LinkedIn or Slack shows that project. The pages are in `sitemap.xml`; `/work` redirects to `/#work`; an unknown slug gets the 404 page.
- A case-study address opens straight on its board: no intro and no Render/Raster picker, in Render unless a mode was chosen before. `?intro=1` still plays the intro.
- Opening a board from the page changes the address and adds one history entry, so the browser's Back closes it and Forward reopens it. The board has Previous and Next between the four, with a position line ("W.02, 2 of 4") that a screen reader hears on each step. Stepping replaces the address without adding history. The close button reads "Close".
- Climate Controller's gallery shows three captures from its public Wokwi simulation: the wiring diagram, the running simulation with serial readings, and the relay close-up. No firmware code is shown. The board links to the simulation.
- `scripts/check-work-pages.mjs` and `scripts/check-route.mjs` run in CI and on release (see `scripts/README.md`).

### Changed

- Climate Controller is described as a simulated prototype: "Simulated prototype. The PCB is designed and not yet fabricated. Logic tested in the Wokwi simulator." Wording that implied a built board is gone.
- A featured project's board adds "Key decisions" (each choice with its reason) and "Result" after "Challenge & Build", for Glitched Server, SMART-LIFE INCLUSION and KrishiNexus OS. The text lives in `src/lib/cases.ts` and loads with the board, so the first load does not grow. A board without this text shows neither section, never a placeholder.
- Contact says "Open to freelance work and collaborations." above the contact line, on every layout and on the no-JS page. It turns red only while it says "Copied".
- A case study's board opens with an "At a glance" strip under the title: what it is, my role and the result in one line each, with its links, before any image. The result line is a shortened form of the board's Result section and adds no new facts.
- Climate Controller's board leads with a 3D render of its circuit board, approved by the owner as the one exception to the project's no-layout rule. The render shows no component values or part numbers, and its traces are only faint. The flat layout drawings, which show all of these, stay off the site.
- Each of the four case studies has a "Read the case study" button that opens its board. Boards used to open only from the 3D cards, so keyboard users, phones before the 3D scene loads and devices that never load it could not reach them. Escape or Back returns focus to the button.

### Fixed

- Small labels (section labels, project numbers and kinds, Previous and Next project, the Contact tiles) are back to their small tracked size, 12 to 13 px depending on screen width. They had been showing at body size, 18 px, because the label style pointed at font and size settings the theme had removed, so labels looked as loud as the project titles beside them.
- Every keyboard stop shows a focus ring: red on content, the control's own ink on the nav and footer, dotted in Raster. The Work list and its Previous and Next buttons had none, and the nav keys' ring disappeared on the dark bar once you scrolled.
- Tab reaches the contact links before "Back to top", in the same order they are drawn.
- Tabbing through the About and Lab cards on desktop keeps the focused control in view. Where a card is taller than the screen and scrolls inside a window, the page now scrolls to show the control instead of leaving it hidden below the window.
- The build preloads the name font again: Bodoni Moda for light mode (Render) and Jersey 25 for dark mode (Raster). The preload step was still looking for Archivo, a font the site no longer uses, so it had been preloading nothing. The build now fails if a listed font is missing.
- Glitched Server, Climate Controller and SMART-LIFE INCLUSION no longer show the internal caption "Title plate. Set from the project name, not a project image." under their plate.
- On phones, a long repository link (such as ShadowAstra's) could not wrap, so the page laid out wider than the screen and cut off the Menu button and the Render/Raster switch. Repository links now wrap after a slash.
- The Contact scene's hand-drawn hint says "tap to copy" on touch screens instead of "click to copy".
- On phones the portrait no longer covers the place and clock lines at the top of the hero.
- The 3D Work cards print the project's number and year (such as "W.01 / 2026") in the corner where they printed the internal label "TITLE PLATE".
- On phones and tablets the Render/Raster switch hides while you scroll down and comes back when you scroll up, so it no longer sits over text.
- On screens taller than they are wide, such as upright tablets, the hero stacks as on a phone. Before, the role column shrank to about 40 to 80 px and cut off "Creator & Developer". On desktop the role column now keeps clear of the portrait's shoulder.
- The hand-drawn hints match the device: "click" on the Work cue and "click screen" on the About table with a mouse, "tap" on touch screens. In Raster the About hint no longer runs past the edge of its sketch.
- The SMART-LIFE INCLUSION title plate reads on phones and tablets: its dithered letters scale with the plate and start at 60% ink instead of fading out on the left.
- On phones and in the stacked layout, each project's name is no longer repeated under its own row.
- The browser tab and share title is "Mohammed Parvez · Raster & Render", so the name shows in tabs, bookmarks and search results.
- The release check catches Placeholder Lab entries again. It looked for a `data-dummy` marker that nothing on the site wrote, so it could never fire. The no-JS page now marks each placeholder entry.

### Performance

- The main stylesheet no longer carries six Tailwind utilities nothing uses (`transform`, `shadow`, `ring`, `blur`, `filter`, `outline`) or the 33 `@property` rules they pulled in. Tailwind scans every source file, so ordinary words in code, such as `.filter(` or the "ring" registry key, were read as class names. About 0.6 KB less on the first load, gzipped.
- The loading screen paints as soon as the stylesheet arrives, about 1 s on a throttled phone instead of about 2.2 s. Its first frame (the doors, "Loading" and the 0 % counter) is what the intro script would draw anyway, so it no longer waits for the main script; only the Sound key stays hidden until the script can read the saved setting. The inline style's hash in the Content-Security-Policy (`vercel.json`) changes with it.
- While the loading screen covers the page, the hero shader draws only when something changes, not every frame. It still draws once to warm up, but no longer spends about half a second of phone CPU on frames nobody can see.
- The loading counter no longer checks the device type on every frame (two media queries and a forced layout each time); the answer is worked out once.
- Phones answer taps while the 3D scene builds. The scene used to build in one go, blocking the page for about 3 s on a slow phone, so a tap during that time waited for all of it. It now builds in small steps and hands control back to the browser between them:
  - The scene adds one station, one card face and one hand-drawn sketch at a time.
  - Shaders compile in the background where the browser supports it, so the first frame no longer stalls on them. It waits at most 1.5 s, then draws anyway.
  - Card and contact text is fitted from a size estimate, not by trying every font size from the largest down. Each canvas font size costs a few milliseconds the first time it is measured.
  - Picking a look in the intro paints straight away. The hand-off's first changes were animations Chrome does not count as a paint, so the measured response ran on until the look switched, about 0.7 s later on a slow phone.
  - Test conditions: a local production build on a simulated phone (393 × 851 px) with a 6× slower CPU, 150 ms latency and 1.6 Mbps. First visits ran with an empty cache; return visits were served with the site's cache headers and a warm cache.
  - On a first visit to dark mode, picking light mode in the intro and then scrolling and tapping through Work, the slowest response (Interaction to Next Paint) went from 640–808 ms to 152–184 ms. On a first visit to light mode it went from 152–160 ms to 136 ms.
  - The slowest single block of main-thread work after the first scroll went from about 3.1–3.5 s to under 0.5 s (4× slower CPU).
  - Paint times and layout shift are unchanged: first paint and Largest Contentful Paint about 2 s on a first visit, Largest Contentful Paint about 1.3 s on a return visit, layout shift under 0.01. The look of the scene is unchanged.
- Less is downloaded before a look is picked, and nothing on screen changes. Measured with `scripts/measure-perf.mjs` on a local build in headless Chrome (median of 3; phone = 390 × 844, 1.6 Mbit/s, 150 ms latency, 4× slower CPU), not on real devices:
  - The 3D library and desk model start downloading after the pick, not during the intro. A first desktop visit loads 558 to 604 KB before the pick instead of 854 KB; the desk is ready at about the same time as before.
  - With reduced motion, nothing 3D downloads until the first scroll, tap or key: 606 KB in total instead of 1297 KB.
  - A case-study link on a phone no longer downloads the 3D library (812 KB instead of 1037 KB).
  - The handwriting font, the other look's name font and the phone cover images load after the pick. A phone loads 558 KB before the pick instead of 662 KB.
- Layout shift: the loading counter keeps a fixed width, and a case-study link sets the desk layout before it jumps to Work. Desktop first visit 0.07 to 0.08 down to 0.000 to 0.008; desktop case-study link 0.158 down to 0 in most runs (one run in five still shows a 0.068 shift).
- The hero's dot field is built in small steps, and its graphics setup and texture bake run as separate tasks. Main-thread blocking on a phone fell by about 30 % in Render (855 to 586 ms) and 14 % in Raster (757 to 650 ms); on a phone case-study link it fell from 1774 to 643 ms.
- `scripts/measure-perf.mjs` measures bytes before and after the pick, 3D timing, layout shift sources, long tasks and a new `rr:scene-ready` mark, with no dependency.

### Changed

- One small-label size in every section and the hero, 12 px on phones and 13 px on desktop: the hero's place, coordinates, clock and hint (10 px on phones and 11 to 12 px on desktop before), the Lab Bench tabs and its readout (11 px on phones before) now match every section label. The two extra label-size settings they used are gone.
- The Lab's heading, lede and Practice/Tools list sit 32 px apart on desktop, the same as the heading and lede in Work and About; they were 24 px.
- "Work with me" reacts like every other text link: it turns red with a thicker underline on hover and keyboard focus, and presses down when clicked. Links in the hero had been left out of the shared link states. A project board's links do the same now; before, only their underline turned red.
- The hero leads with what I build: "I build graphics software, embedded hardware and AR applications.", at three quarters of the old heading size so the sentence fits in three lines on desktop and stays clear of the portrait's face in Raster. "Creator & Developer" moves into the facts below it. A "Work with me" link under the facts scrolls to Contact. To stay inside the first-load budget, an unused style for disabled links is gone (nothing on the site is ever disabled).
- On wide desktop screens the content card grows with the screen, up to 720 px. Before, it stopped at 580 px, so on a 1920 px screen it took about 30% of the width; it now keeps the same balance with the 3D desk as at 1440 px.
- The Lab shows only its real entries, the Bench and NASA Space Apps. The six placeholder entries are gone from the 3D tray and the no-JS page, and the tray sizes itself to the cards it has, with no empty slots.
- Calmer scrolling, with the 3D Work desk as the one signature moment: only the Work heading rises as you scroll; the About, Lab and Bench headings stand still. Unused code for the old "reading light" word dimming, section parallax and the Bench frame wipe is removed.
- The 3D models and the project and portrait images are cached for an hour, then refreshed in the background, so repeat visits no longer re-check every file with the server.
- Project board images are WebP instead of PNG: 7.3 MB down to 2.6 MB across the 44 images. Each image uses lossless WebP where that is smaller (mostly flat interface screens), and lossy quality 85 otherwise.
- CI runs the release check with `--allow-dummy`: Placeholder Lab entries and missing board images show as warnings on the run. The release workflow still fails on them.
- Faster first load on phones:
  - The hero portrait is preloaded with the HTML: the ink mask in light mode, the pixel portrait in dark mode.
  - The intro loads the page's own look first and the other look after it, so the two do not share bandwidth before the first paint.
  - The 3D scene (three.js and the desk model) starts loading only after the hero has painted.
  - The footer's cat and garden (code and two image atlases, about 550 KB) load only when the footer comes within two screens.
  - In Lighthouse's simulated phone test on a local build (median of 5 runs), light mode went from a score of 0.51 to 0.62, with page weight down from 1.6 MB to 1.06 MB and Largest Contentful Paint from 7.5 s to 5.3 s. Dark mode went from 0.67 to 0.71, with Largest Contentful Paint from 4.6 s to 3.9 s.
- On phones, Work folds each project to its name and one-line summary, with a "Show details" button that opens its plate, facts and repository link. The section is about half as long: 5,200 px instead of 10,700 px on a 375 px wide screen. Tablets and desktop still show every detail.
- First visits on phones reach the view picker sooner:
  - Phones load the 3D scene (three.js and the desk model, about 600 KB) on the first scroll, tap or key press, not while the intro runs. Tablets and desktop still load it during the intro.
  - The picker appears once its own fonts are in. The portraits keep loading while the visitor chooses, and the hero still waits for its portrait.
  - The portrait is preloaded only on visits that skip the intro. On a first visit it no longer competes with the picker's fonts.
  - The page under the intro is not painted until the intro starts to lift, so the browser's Largest Contentful Paint measures the intro the visitor sees. After 10 s the page shows under the intro anyway, so crawlers, link previews and audits that never pick a view still see it.
  - On a throttled phone (4x slower CPU, 1.6 Mbps, 150 ms latency), the picker appears at 6.0 s instead of 9.5 s. Largest Contentful Paint went from 3.3 s to 2.6 s, and the bytes loaded before the first interaction from 1.4 MB to 1.0 MB. On a return visit, 0.66 MB loads before the first interaction instead of 0.88 MB.
  - In Lighthouse's simulated phone test (median of 5 runs, run back to back against the previous build), light mode went from 0.63 to 0.66 and dark mode from 0.73 to 0.71. Page weight dropped from 1.06 MB to 0.66 MB in both. Total Blocking Time went from 475 ms to 393 ms in light mode and from 399 ms to 356 ms in dark mode. Simulated Largest Contentful Paint improved in light mode (5.4 s to 5.0 s) but got worse in dark mode (3.9 s to 4.4 s).
- The bundle check now gives `index.html` its own 8 KB gzip ceiling. Its no-JavaScript copy of the project list grows with every project. The CSS and JavaScript on the fast path keep their 1.0.0 allowance of 108148 B.
- The CI Lighthouse performance check (minimum 0.95) now warns instead of failing. GitHub's runners have no GPU, so the 3D page renders in software there and scores about 0.58. With a GPU it scores 0.93–0.96. Accessibility, best practices and SEO still fail the job.
- The workflows now use GitHub Actions that run on Node.js 24: `checkout` and `setup-node` v5, `upload-artifact` v6, `download-artifact` v7. The v4 actions ran on the deprecated Node.js 20.
- CI also runs Lighthouse as a phone (its simulated mid-range phone on slow 4G, 3 runs) in its own job. It only warns, never fails the build: it warns when Largest Contentful Paint is over 2.5 s, the phone goal. The runner has no GPU, so read its numbers as a trend between commits, not as what a real phone sees; real-visitor numbers come from Vercel Speed Insights. On a first visit Largest Contentful Paint times the intro, not the page under it (see "First visits on phones reach the view picker sooner" above).
- Both Lighthouse jobs write their median scores and timings to the run's summary page, and a missed target shows as a warning on the run instead of only in the log (`scripts/lighthouse-summary.mjs`).

## [1.0.0] - 2026-11-25

### Added

- One-page portfolio site built around a three.js desk scene that the page scrolls through.
- Two looks, Render (paper and ink) and Raster (dark pixel grid), with a view picker shown when a new tab opens.
- Work section with six projects, shown as 3D cards that open into full-view project boards.
- About section and Contact section.
- Lab section with a live rasterization bench.
- Static version of the same content, served without WebGL or JavaScript.
- Reduced-motion mode.
- CI checks for bundle size, tracked assets, secrets and release placeholders.
- Release workflow that publishes a GitHub Release when a version tag is pushed.
