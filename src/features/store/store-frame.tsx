"use client";

import type { ReactNode } from "react";
import { useMe } from "@/features/auth/api";
import { StoreHeader } from "./store-header";

/**
 * The storefront's frame (05 §10): header, a centred column, and a footer. Catalog search, the
 * cart and the category chips join the header when the storefront API (task 5.4) serves them.
 */
export function StoreFrame({ children }: { children: ReactNode }) {
  const me = useMe();
  const customer = me.data?.user.type === "customer" ? (me.data.customer ?? null) : null;
  const shopName = me.data?.business.name ?? "SuperShop";
  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <StoreHeader
        shopName={shopName}
        homeHref={customer ? "/my-account" : "/sign-in"}
        customerName={customer?.name ?? null}
        accountHref={customer ? "/my-account" : "/sign-in"}
      />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6">{children}</main>
      <footer className="border-t bg-background">
        <p className="mx-auto w-full max-w-6xl px-4 py-4 text-xs text-muted-foreground">
          {shopName} · prices in taka (৳), VAT included
        </p>
      </footer>
    </div>
  );
}
