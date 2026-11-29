// Release gate for placeholder text and unfinished content.
// Usage: node scripts/check-release.mjs [distDir] [--allow-dummy]
// Fails on bracketed placeholder prose like "[repo link pending]" in built .html/.js. Also fails on unfinished content
// unless --allow-dummy is passed (CI allows it and lists it as warnings; the release workflow does not):
//  - a data-dummy marker: the no-JS page marks every Lab entry still flagged `dummy: true` in content.ts;
//  - a project board image missing from dist/images/projects/<id>/ (hero.webp, 01.webp to 03.webp), for every project
//    the no-JS page lists (its article ids are plate-<id>).
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Bracketed text that starts with a letter, holds a space, has no quotes or code punctuation, and says pending or placeholder.
const BRACKET = /\[([A-Za-z][^\][\n"'`{}();=<>]*\s[^\][\n"'`{}();=<>]*)\]/g
const WORDS = /\b(pending|placeholder)\b/i
const DUMMY = /data-dummy/g

export const bracketHits = (s) => [...s.matchAll(BRACKET)].map((m) => m[0]).filter((m) => WORDS.test(m))

// Self-check: the pattern catches placeholder prose and leaves CSS attribute selectors and JS index strings alone.
assert.deepEqual(bracketHits('a "[repo link pending]" b'), ['[repo link pending]'])
assert.deepEqual(bracketHits('[render pending: credits to confirm]'), ['[render pending: credits to confirm]'])
assert.deepEqual(bracketHits('el["placeholder"]'), [])
assert.deepEqual(bracketHits('input[placeholder]'), [])
assert.deepEqual(bracketHits('[a b c]'), [])

const args = process.argv.slice(2)
const allowDummy = args.includes('--allow-dummy')
const dist = args.find((a) => !a.startsWith('--')) ?? 'dist'
if (!existsSync(dist)) {
  console.error(`${dist} missing. Run npm run build first.`)
  process.exit(1)
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]))

const errors = []
let dummies = 0
for (const f of walk(dist).filter((p) => /\.(html|js)$/.test(p))) {
  const s = readFileSync(f, 'utf8')
  for (const hit of new Set(bracketHits(s))) errors.push(`${f}: placeholder text ${hit}`)
  const n = (s.match(DUMMY) ?? []).length
  dummies += n
}

// Board images: every project in the no-JS page needs its four files.
const SLOTS = ['hero', '01', '02', '03']
const index = join(dist, 'index.html')
const ids = existsSync(index) ? [...new Set([...readFileSync(index, 'utf8').matchAll(/<article id="plate-([a-z0-9-]+)"/g)].map((m) => m[1]))] : []
if (!ids.length) errors.push(`${index}: no project articles (<article id="plate-<id>">) found, so board images were not checked`)
const unfinished = []
for (const id of ids) {
  const missing = SLOTS.filter((s) => !existsSync(join(dist, 'images', 'projects', id, `${s}.webp`)))
  if (missing.length) unfinished.push(`${id}: board image(s) missing: ${missing.join(', ')}`)
}
if (dummies) unfinished.unshift(`${dummies} Lab entr${dummies === 1 ? 'y' : 'ies'} still marked Placeholder`)
if (!allowDummy) errors.push(...unfinished)

console.log(`check-release: ${errors.length} problem(s), ${unfinished.length} unfinished item(s)${allowDummy ? ' allowed' : ''}`)
for (const e of errors) console.error(`  ${e}`)
// Allowed items still show: as warnings on the GitHub run page, or as plain lines locally.
if (allowDummy) for (const u of unfinished) console.log(process.env.GITHUB_ACTIONS ? `::warning title=Unfinished content::${u}` : `  warning: ${u}`)
process.exit(errors.length ? 1 : 0)
