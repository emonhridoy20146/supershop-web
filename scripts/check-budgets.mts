/**
 * Checks the back-office route JavaScript budget after `next build` (05 §11, D-229).
 *
 *   node scripts/check-budgets.mts            fail when a route is over its budget
 *   node scripts/check-budgets.mts --write    lower allowances to what routes weigh now
 *   node scripts/check-budgets.mts --baseline record every route now over the budget (first run only)
 *
 * Sizes are gzip at the default level, as the server sends them.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import {
  checkBudgets,
  nextAllowances,
  routeBytes,
  type BudgetFile,
  type RouteVerdict,
  type RouteWeight,
} from "./budget-model.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, ".next");
const BUDGET_FILE = path.join(ROOT, "perf-budgets.json");
/** App Router pages of the back office (05 §11 sets the budget for these). */
const BACK_OFFICE = "/(backoffice)/";
const LISTED = 15;
const JSON_INDENT = 2;
/** Width of the kB column in the listings. */
const KB_COLUMN = 6;

interface RouteStats {
  readonly route: string;
  readonly firstLoadChunkPaths: readonly string[];
}

const readJson = <T,>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;

const sizes = new Map<string, number>();
function gzipSize(chunk: string): number {
  const known = sizes.get(chunk);
  if (known !== undefined) return known;
  const size = gzipSync(readFileSync(path.join(ROOT, chunk))).length;
  sizes.set(chunk, size);
  return size;
}

function measure(): RouteWeight[] {
  const stats = readJson<RouteStats[]>(path.join(DIST, "diagnostics/route-bundle-stats.json"));
  const manifest = readJson<{ rootMainFiles: string[] }>(path.join(DIST, "build-manifest.json"));
  const pages = readJson<Record<string, string>>(path.join(DIST, "app-path-routes-manifest.json"));
  const framework = new Set(manifest.rootMainFiles.map((file) => `.next/${file}`));
  const backOffice = new Set(
    Object.entries(pages)
      .filter(([page]) => page.startsWith(BACK_OFFICE))
      .map(([, route]) => route),
  );
  return stats
    .filter((entry) => backOffice.has(entry.route))
    .map((entry) => ({
      route: entry.route,
      bytes: routeBytes(entry.firstLoadChunkPaths, framework, gzipSize),
    }));
}

const line = (verdict: RouteVerdict) =>
  `  ${verdict.kb.toFixed(1).padStart(KB_COLUMN)} kB (may be ${verdict.allowedKb}) ${verdict.route}`;

function main() {
  const file = readJson<BudgetFile>(BUDGET_FILE);
  const weights = measure();
  const [, , ...flags] = process.argv;
  const args = new Set(flags);
  if (args.has("--write") || args.has("--baseline")) {
    const allowances = nextAllowances(weights, file, args.has("--baseline"));
    writeFileSync(BUDGET_FILE, `${JSON.stringify({ ...file, allowances }, null, JSON_INDENT)}\n`);
    console.log(`Wrote ${Object.keys(allowances).length} allowances to perf-budgets.json`);
  }
  const report = checkBudgets(weights, readJson<BudgetFile>(BUDGET_FILE));
  console.log(
    `Route JavaScript (05 §11): ${report.withinBudget} of ${report.total} back-office routes within ${file.budgetKb} kB gzipped; ${report.total - report.withinBudget} on a recorded allowance.`,
  );
  if (report.lighter.length > 0) {
    console.log(`${report.lighter.length} routes got lighter; run \`pnpm budget --write\`:`);
    console.log(report.lighter.slice(0, LISTED).map(line).join("\n"));
  }
  if (report.stale.length > 0) {
    console.error(`Allowances for routes that no longer exist: ${report.stale.join(", ")}`);
    console.error("Run `pnpm budget --write` to drop them.");
  }
  if (report.over.length > 0) {
    console.error(`${report.over.length} routes are over their JavaScript budget:`);
    console.error(report.over.map(line).join("\n"));
    console.error("Code-split what the route does not need to show first (05 §11).");
  }
  if (report.over.length > 0 || report.stale.length > 0) process.exitCode = 1;
}

main();
