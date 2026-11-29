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
