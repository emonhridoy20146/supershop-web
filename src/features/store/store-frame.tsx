"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useMe } from "@/features/auth/api";
import { StoreHeader } from "./store-header";
import { StoreProvider, useStore } from "./store-state";

/** The storefront's frame (05 §10): header with search and cart, a centred column, a footer. */
export function StoreFrame({ children }: { children: ReactNode }) {
  return (
    <StoreProvider>
      <div className="flex min-h-dvh flex-col bg-muted/30">
        <Suspense fallback={<HeaderFallback />}>
          <Header />
        </Suspense>
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6">{children}</main>
        <Footer />
      </div>
    </StoreProvider>
  );
}

/** The shop's name: from the signed-in session; the public API does not give it yet. */
function useShopName() {
  const me = useMe();
  return me.data?.business.name ?? "SuperShop";
}

function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const store = useStore();
  const shopName = useShopName();
  const query = params.get("q") ?? "";
  return (
    <StoreHeader
      // A new search box when the search in the address changes (back and forward).
      key={`${pathname}?${query}`}
      shopName={shopName}
      homeHref="/"
      customerName={store.customer?.name ?? null}
      accountHref={store.customer ? "/my-account" : "/sign-in"}
      search={{
        initial: query,
        onSubmit: (text) => router.push(text ? `/?q=${encodeURIComponent(text)}` : "/"),
      }}
      cart={{ href: "/cart", count: store.count }}
    />
  );
}

function HeaderFallback() {
  const store = useStore();
  return (
    <StoreHeader
      shopName="SuperShop"
      homeHref="/"
      customerName={store.customer?.name ?? null}
      accountHref={store.customer ? "/my-account" : "/sign-in"}
    />
  );
}

function Footer() {
  const shopName = useShopName();
  return (
    <footer className="border-t bg-background">
      <p className="mx-auto w-full max-w-6xl px-4 py-4 text-xs text-muted-foreground">
        {shopName} · prices in taka (৳), VAT included
      </p>
    </footer>
  );
}
