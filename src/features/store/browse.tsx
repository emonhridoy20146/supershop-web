"use client";

import { paisa } from "@supershop/shared";
import { ChevronRight, PackageSearch } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Money } from "@/components/money";
import { EmptyState, ErrorState } from "@/components/states";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import type { StoreCategory } from "./model";

/** 05 §10: category chips under the header, scrolling sideways on a phone. */
export function CategoryNav({
  categories,
  active,
  hrefOf,
  allHref,
}: {
  categories: readonly StoreCategory[];
  /** The open category's slug; null on the home page. */
  active: string | null;
  hrefOf: (slug: string) => string;
  allHref: string;
}) {
  const chips: readonly { slug: string | null; name: string; href: string }[] = [
    { slug: null, name: "All", href: allHref },
    ...categories.map((category) => ({
      slug: category.slug,
      name: category.name,
      href: hrefOf(category.slug),
    })),
  ];
  return (
    <nav aria-label="Categories" className="-mx-4 overflow-x-auto px-4 pb-1">
      <ul className="flex w-max gap-2">
        {chips.map((chip) => {
          const current = chip.slug === active;
          return (
            <li key={chip.slug ?? "all"}>
              <Link
                href={chip.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center rounded-full border px-4 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring",
                  current
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-accent",
                )}
              >
                {chip.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Products in a grid of 2 on a phone up to 5 on a wide screen, with all four states. */
export function ProductGrid({
  loading,
  error,
  onRetry,
  count,
  emptyTitle,
  emptyDescription,
  children,
}: {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  count: number;
  emptyTitle: string;
  emptyDescription: string;
  children: ReactNode;
}) {
  const grid = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";
  if (loading)
    return (
      <div className={grid} role="status" aria-busy="true" aria-label="Loading products">
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <Skeleton className="aspect-square w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
    );
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (count === 0)
    return <EmptyState icon={PackageSearch} title={emptyTitle} description={emptyDescription} />;
  return <div className={grid}>{children}</div>;
}

/** 05 §10: the sticky cart bar with the item count and total; hidden while the cart is empty. */
export function CartBar({
  count,
  totalPaisa,
  href,
}: {
  count: number;
  totalPaisa: number;
  href: string;
}) {
  if (count <= 0) return null;
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-4 border-t bg-background/95 px-4 py-3 backdrop-blur">
      <Link
        href={href}
        className="mx-auto flex h-12 w-full max-w-xl items-center justify-between gap-3 rounded-lg bg-primary px-4 text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="text-sm">
          {count} item{count === 1 ? "" : "s"} ·{" "}
          <span className="font-semibold tabular-nums">
            <Money value={paisa(totalPaisa)} />
          </span>
        </span>
        <span className="flex items-center gap-1 font-medium">
          View cart
          <ChevronRight className="size-4" aria-hidden />
        </span>
      </Link>
    </div>
  );
}
