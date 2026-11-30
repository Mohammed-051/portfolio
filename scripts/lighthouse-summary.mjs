// Lighthouse CI summary: node scripts/lighthouse-summary.mjs <lhci output dir> <label>
// Reads the manifest.json and assertion-results.json that `lhci autorun` writes (filesystem upload), adds the median run's
// scores and timings to the GitHub job summary, and turns each failed assertion into a GitHub annotation, so a "warn"
// assertion shows on the run page instead of only in the log. Never fails the job: lhci itself decides pass or fail.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const [dir = ".lighthouseci", label = "Lighthouse"] = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const out = (md) => (process.env.GITHUB_STEP_SUMMARY ? appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n") : console.log(md));

try {
  const runs = read(join(dir, "manifest.json"));
  const rep = runs.find((r) => r.isRepresentativeRun) ?? runs[0];
  // jsonPath is absolute on the machine that ran lhci; fall back to the same file name inside dir.
  const lhr = read(existsSync(rep.jsonPath) ? rep.jsonPath : join(dir, basename(rep.jsonPath.replaceAll("\\", "/"))));
  const a = lhr.audits;
  const pct = (s) => (s == null ? "n/a" : String(Math.round(s * 100)));
  const lines = [
    `### ${label}`,
    "",
    `${lhr.configSettings.formFactor}, ${lhr.configSettings.throttlingMethod} throttling, median of ${runs.length} run(s).`,
    "",
    "| Performance | Accessibility | Best practices | SEO |",
    "| --- | --- | --- | --- |",
    `| ${pct(rep.summary.performance)} | ${pct(rep.summary.accessibility)} | ${pct(rep.summary["best-practices"])} | ${pct(rep.summary.seo)} |`,
    "",
    "| First Contentful Paint | Largest Contentful Paint | Total Blocking Time | Cumulative Layout Shift | Speed Index |",
    "| --- | --- | --- | --- | --- |",
    `| ${["first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"].map((k) => a[k]?.displayValue ?? "n/a").join(" | ")} |`,
  ];
  out(lines.join("\n"));

  const resultsPath = join(dir, "assertion-results.json");
  for (const r of existsSync(resultsPath) ? read(resultsPath) : []) {
    if (r.passed) continue;
    const kind = r.level === "error" ? "error" : "warning";
    // Timing audits are in milliseconds; scores and layout shift are small fractions.
    const ms = r.name === "maxNumericValue" && r.actual >= 10 ? " ms" : "";
    const value = typeof r.actual === "number" ? (ms ? Math.round(r.actual) : Math.round(r.actual * 1000) / 1000) : r.actual;
    console.log(`::${kind} title=${label}::${r.auditTitle ?? r.auditId} is ${value}${ms}; the target is ${r.operator} ${r.expected}${ms}`);
  }
} catch (e) {
  console.log(`::warning title=${label}::No Lighthouse summary: ${e.message}`);
}
