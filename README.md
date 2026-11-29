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
