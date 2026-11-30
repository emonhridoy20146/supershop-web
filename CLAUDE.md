# web — SuperShop web app

@AGENTS.md

Independent project. Next.js 16 (App Router) + React 19 + Tailwind 4, TypeScript.
Back office, web POS + customer display, storefront, supplier portal. The POS screens live in
`pos-ui/` (`@supershop/pos-ui`, D-077): a self-contained package with no Next.js imports and
nothing from `src/`, consumed as `file:./pos-ui` (run `pnpm sync:shared` after changing it);
its tests and lint run with this project's `pnpm check`. UI only: no database
access and no business rules — everything comes from the API through `/api/*`.

**Read first:** `../CLAUDE.md` (all hard rules) and `../docs/PROGRESS.md`.

| Doing              | Read                                                                         |
| ------------------ | ---------------------------------------------------------------------------- |
| Any screen         | `../docs/05-design-system.md` (and its §13 checklist before calling it done) |
| Routes and folders | `../docs/02-architecture.md` §5                                              |
| Calling the API    | `../docs/04-api-conventions.md`                                              |
| POS screens        | `../docs/05-design-system.md` §9, `../docs/07-business-rules.md`             |

Reminders specific to this project:

- This Next.js version differs from older ones. Read the guides in
  `node_modules/next/dist/docs/` before using a Next.js API.
- Use design tokens and `src/components/ui` + shared composites. No hard-coded colours.
- Money is shown with `<Money>` / `formatBDT()` and entered with `<MoneyInput>`; never do
  arithmetic on money in a component — use `@supershop/shared`.
- Every screen: loading, empty, error states; works at 360 px; keyboard accessible.
- Hiding a button is not security. The API enforces permissions.
- English only. No i18n.

Commands: `pnpm dev` · `pnpm check` · `pnpm build` · `pnpm sync:shared`
