"use client";

import { Search, ShoppingCart, Store, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";

/** "9+" past nine, so the badge stays one size. */
export function cartBadge(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/** The first word of a name, for the header's account button. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export interface StoreHeaderProps {
  readonly shopName: string;
  /** The shop's logo; the store icon without one. */
  readonly logoUrl?: string | null;
  readonly homeHref: string;
  /** The signed-in customer's name; null shows "Sign in". */
  readonly customerName: string | null;
  readonly accountHref: string;
  /** Present once the catalog can be searched (05 §10: sticky search). */
  readonly search?: {
    readonly initial: string;
    readonly onSubmit: (query: string) => void;
  };
  /** Present once there is a cart: its link and how many items it holds. */
  readonly cart?: { readonly href: string; readonly count: number };
}

/** The storefront's header: shop, account, cart, and the search box kept in view (05 §10). */
export function StoreHeader({
  shopName,
  logoUrl = null,
  homeHref,
  customerName,
  accountHref,
  search,
  cart,
}: StoreHeaderProps) {
  const [query, setQuery] = useState(search?.initial ?? "");
  const badge = cart ? cartBadge(cart.count) : null;
  return (
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
        <Link
          href={homeHref}
          className="flex min-w-0 items-center gap-2 rounded-md font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt=""
              width={32}
              height={32}
              unoptimized
              className="size-8 shrink-0 rounded-lg object-contain"
            />
          ) : (
            <span className="grid size-8 shrink-0 place-content-center rounded-lg bg-primary text-primary-foreground">
              <Store className="size-4" aria-hidden />
            </span>
          )}
          <span className="truncate">{shopName}</span>
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <Link
            href={accountHref}
            className="flex h-10 items-center gap-2 rounded-md px-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <UserRound className="size-5" aria-hidden />
            <span className="max-w-28 truncate">
              {customerName ? firstName(customerName) : "Sign in"}
            </span>
          </Link>
          {cart ? (
            <Link
              href={cart.href}
              aria-label={`Cart, ${cart.count} item${cart.count === 1 ? "" : "s"}`}
              className="relative grid size-10 place-content-center rounded-md hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ShoppingCart className="size-5" aria-hidden />
              {badge ? (
                <span
                  aria-hidden
                  className="absolute top-0.5 right-0.5 grid h-5 min-w-5 place-content-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground"
                >
                  {badge}
                </span>
              ) : null}
            </Link>
          ) : null}
        </div>
        {search ? (
          <form
            role="search"
            className="relative w-full md:order-none md:ml-4 md:w-auto md:flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              search.onSubmit(query.trim());
            }}
          >
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search products"
              placeholder="Search rice, oil, soap…"
              enterKeyHint="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={cn("h-10 pl-9")}
            />
          </form>
        ) : null}
      </div>
    </header>
  );
}
