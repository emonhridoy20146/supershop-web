# SuperShop Web

Back office, web POS with customer display, online store, and supplier portal.
Next.js 16, React 19, Tailwind CSS 4, TypeScript.

```bash
cp .env.example .env.local
pnpm install
pnpm dev          # http://localhost:3000  (needs the API running on :4000)
pnpm check        # lint + typecheck
pnpm build
```

Requires the `shared` project in `../shared` and the API (`../api`). The browser calls
same-origin `/api/*`, which Next.js forwards to `API_URL`. Documentation: `../docs`.

## End-to-end tests

Playwright drives a running web app that talks to a running API with a seeded database
(`../docs/PROGRESS.md` has the local commands). They are not part of `pnpm check`.

```bash
E2E_BASE_URL=http://localhost:3000 E2E_PASSWORD='<the seeded owner password>' pnpm test:e2e
```

`E2E_USERNAME` defaults to `owner`. The password is `SEED_OWNER_PASSWORD` from the API's `.env`;
never commit it. Chromium must be available to Playwright (`pnpm exec playwright install chromium`
on a fresh machine). Reports go to `playwright-report/` and `test-results/` (git-ignored).

### Web vitals

`e2e/web-vitals.spec.ts` checks 05 §11 (LCP < 2.5 s, CLS < 0.1, INP < 200 ms) on the phone
project, slowed to Lighthouse's mobile profile (150 ms round trip, 1.6 Mbps down, 750 kbps up,
CPU 4× slower; D-236). Development-server timings mean nothing, so it runs only against a
production build, served on the origin the API accepts:

```bash
API_URL=http://localhost:4000 pnpm build && API_URL=http://localhost:4000 pnpm start
E2E_PRODUCTION_BUILD=1 E2E_PASSWORD='<the seeded owner password>' pnpm test:e2e e2e/web-vitals.spec.ts --project=phone
```

Each page's numbers are attached to the test result as annotations.
