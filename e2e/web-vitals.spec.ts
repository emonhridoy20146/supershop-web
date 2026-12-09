import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { requirePassword, signIn } from "./helpers";

/**
 * Task 8.5 web (05 §11): Largest Contentful Paint under 2.5 s, CLS under 0.1 and INP under
 * 200 ms on a mid-range Android phone over 4G. The phone project (Pixel 7 screen) is slowed to
 * Lighthouse's mobile profile: 150 ms round trip, 1.6 Mbps down, 750 kbps up and a CPU four
 * times slower (D-236). Timings from `next dev` mean nothing, so this runs against
 * `pnpm build && pnpm start` only, with E2E_PRODUCTION_BUILD=1 (README "Web vitals").
 *
 * CLS is the sum of every shift without recent input, which is never less than the windowed
 * CLS the browser reports. INP is the slowest interaction seen, which with this few
 * interactions is what the browser reports too.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => !isMobile, "Measured on the phone, the slower case");
test.skip(
  process.env.E2E_PRODUCTION_BUILD !== "1",
  "Needs a production build: pnpm build && pnpm start, then E2E_PRODUCTION_BUILD=1",
);

const LCP_MS = 2500;
const CLS = 0.1;
const INP_MS = 200;
const LONG_TEST_MS = 300_000;
const SETTLE_MS = 1000;
const BITS_PER_BYTE = 8;
const KBPS = 1000;
/** Lighthouse mobile ("slow 4G", moto-class phone): RTT, throughput and CPU slowdown. */
const PHONE_RTT_MS = 150;
const PHONE_DOWN_KBPS = 1638.4;
const PHONE_UP_KBPS = 750;
const PHONE_CPU_SLOWDOWN = 4;
const PHONE_4G = {
  latencyMs: PHONE_RTT_MS,
  downKbps: PHONE_DOWN_KBPS,
  upKbps: PHONE_UP_KBPS,
  cpuSlowdown: PHONE_CPU_SLOWDOWN,
} as const;
/** Smallest event duration the browser reports (Event Timing API). */
const EVENT_THRESHOLD_MS = 16;

const vitalsSchema = z.object({ lcp: z.number(), cls: z.number(), inp: z.number() });
type Vitals = z.infer<typeof vitalsSchema>;

/** Runs in the page before any script: keeps the three numbers on `window.__vitals`. */
function observeVitals(eventThresholdMs: number) {
  const vitals = { lcp: 0, cls: 0, inp: 0 };
  // `durationThreshold` (Event Timing API) is not in TypeScript's DOM lib yet.
  const eventOptions: PerformanceObserverInit & { durationThreshold: number } = {
    type: "event",
    buffered: true,
    durationThreshold: eventThresholdMs,
  };
  Object.assign(window, { __vitals: vitals });
  new PerformanceObserver((list) => {
    list.getEntries().forEach((entry) => {
      vitals.lcp = entry.startTime;
    });
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    list.getEntries().forEach((entry) => {
      const value: unknown = Reflect.get(entry, "value");
      const recentInput: unknown = Reflect.get(entry, "hadRecentInput");
      if (typeof value === "number" && recentInput !== true) vitals.cls += value;
    });
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    list.getEntries().forEach((entry) => {
      const interactionId: unknown = Reflect.get(entry, "interactionId");
      if (typeof interactionId === "number" && interactionId > 0) {
        vitals.inp = Math.max(vitals.inp, entry.duration);
      }
    });
  }).observe(eventOptions);
}

async function slowToPhone4g(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: PHONE_4G.latencyMs,
    downloadThroughput: (PHONE_4G.downKbps * KBPS) / BITS_PER_BYTE,
    uploadThroughput: (PHONE_4G.upKbps * KBPS) / BITS_PER_BYTE,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE_4G.cpuSlowdown });
}

async function vitalsOf(page: Page): Promise<Vitals> {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(SETTLE_MS);
  return vitalsSchema.parse(
    JSON.parse(await page.evaluate(() => JSON.stringify(Reflect.get(window, "__vitals")))),
  );
}

function expectWithinBudget(path: string, vitals: Vitals) {
  test.info().annotations.push({
    type: path,
    description: `LCP ${Math.round(vitals.lcp)} ms, CLS ${vitals.cls.toFixed(3)}, INP ${Math.round(vitals.inp)} ms`,
  });
  // The path goes in the message so a failure names the page.
  expect.soft(vitals.lcp, `LCP of ${path}`).toBeLessThan(LCP_MS);
  expect.soft(vitals.cls, `CLS of ${path}`).toBeLessThan(CLS);
  expect.soft(vitals.inp, `INP of ${path}`).toBeLessThan(INP_MS);
}

test("public pages load fast on a phone over 4G, first visit", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await page.addInitScript(observeVitals, EVENT_THRESHOLD_MS);
  await slowToPhone4g(page);
  await page.goto("/login");
  // Real key presses: fill() sets the value without the key events INP measures.
  await page.getByLabel("Phone number or username").pressSequentially("owner");
  expectWithinBudget("/login", await vitalsOf(page));
  await page.goto("/");
  expectWithinBudget("/ (shop home)", await vitalsOf(page));
});

test("back-office pages load fast on a phone over 4G after sign-in", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  await page.addInitScript(observeVitals, EVENT_THRESHOLD_MS);
  await slowToPhone4g(page);

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.keyboard.press("Escape");
  expectWithinBudget("/dashboard", await vitalsOf(page));

  await page.goto("/products");
  await page.getByRole("searchbox").first().pressSequentially("rice");
  expectWithinBudget("/products", await vitalsOf(page));

  await page.goto("/sales");
  expectWithinBudget("/sales", await vitalsOf(page));
});
