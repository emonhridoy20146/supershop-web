import type { ReactNode } from "react";
import { BrandLogo } from "./logo";

/**
 * The sign-in frame of every portal (docs/02-architecture.md §5): the form in a card, with the
 * brand beside it on a wide screen and above it on a narrow one.
 */
export function AuthFrame({
  portal,
  audience,
  children,
}: {
  /** Which door this is: "Back office", "Supplier portal" … */
  portal: string;
  /** Who it is for, in a few words. */
  audience: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <BrandLogo reversed className="h-9 self-start" />
        <div className="relative z-10 flex max-w-md flex-col gap-5">
          <p className="text-xs font-medium tracking-widest text-primary-foreground/70 uppercase">
            {portal}
          </p>
          <p className="text-4xl leading-tight font-semibold tracking-tight text-balance xl:text-5xl">
            Fresh on the shelf. Exact in the books.
          </p>
          <p className="text-base text-primary-foreground/80">{audience}</p>
        </div>
        <p className="relative z-10 text-xs text-primary-foreground/60">
          Every sale, every taka and every item, in one place.
        </p>
        <div aria-hidden className="pointer-events-none absolute -right-20 -bottom-24 opacity-10">
          <BrandLogo layout="mark" reversed className="h-96" />
        </div>
      </aside>
      <div className="flex flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-10">
        <div className="flex flex-col items-center gap-3 lg:hidden">
          <BrandLogo className="h-7 sm:h-8" />
          <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
            {portal}
          </p>
        </div>
        <div className="w-full max-w-sm rounded-xl border bg-card p-6 text-card-foreground">
          {children}
        </div>
        <p className="text-center text-xs text-muted-foreground lg:hidden">{audience}</p>
      </div>
    </main>
  );
}
