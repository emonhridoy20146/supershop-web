import { formatBDT, paisa } from "@supershop/shared";

// Placeholder proving the monorepo wiring. Replaced by the real app shell in Phase 1 (see ../docs/PROGRESS.md).
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">SuperShop</h1>
      <p className="text-sm opacity-70">
        Project scaffold is running. Sample amount: {formatBDT(paisa(12500050))}
      </p>
    </main>
  );
}
