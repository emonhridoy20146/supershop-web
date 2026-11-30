# @supershop/pos-ui

POS screens shared by the web POS (`web`, `/pos`) and the desktop POS (phase 9). See D-019 and
D-077 in `docs/DECISIONS.md`.

- Self-contained: no Next.js imports and nothing from `web/src` (`@/…`). Lint enforces it.
- Everything the screens need from outside comes through the `PosDataSource` interface
  (`src/data-source.ts`): the web backs it with API calls, the desktop with its local database.
- Prices come from the shared pricing engine (`priceCart()`); the server prices every sale again.
- Styling uses the design tokens (Tailwind classes such as `bg-primary`); the consumer's
  stylesheet defines them and must list this folder as a Tailwind source.
- `web` consumes it as `"@supershop/pos-ui": "file:./pos-ui"`; after a change run
  `pnpm sync:shared` in `web`. Its tests and lint run with `web`'s `pnpm check`.
