"use client";

import { BRAND_NAME } from "@supershop/shared";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useMe } from "@/features/auth/api";
import { legalFacts } from "./policies";
import { useStoreInfo } from "./api";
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
        {/* At least a screen tall: the footer starts below the fold, so content arriving never
            pushes a visible footer away (05 §11, CLS). */}
        <main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-1 flex-col px-4 py-6">
          {children}
        </main>
        <Footer />
      </div>
    </StoreProvider>
  );
}

/** The shop's name: from the signed-in session; the public API does not give it yet. */
/** The shop's name and logo: public details first, the session's as a fallback. */
function useShop() {
  const info = useStoreInfo();
  const me = useMe();
  return {
    name: info.data?.name ?? me.data?.business.name ?? BRAND_NAME,
    logoUrl: info.data?.logoUrl ?? me.data?.business.logoUrl ?? null,
    info: info.data ?? null,
  };
}

function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const store = useStore();
  const shop = useShop();
  const query = params.get("q") ?? "";
  return (
    <StoreHeader
      // A new search box when the search in the address changes (back and forward).
      key={`${pathname}?${query}`}
      shopName={shop.name}
      logoUrl={shop.logoUrl}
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
      shopName={BRAND_NAME}
      homeHref="/"
      customerName={store.customer?.name ?? null}
      accountHref={store.customer ? "/my-account" : "/sign-in"}
    />
  );
}

function Footer() {
  const shop = useShop();
  const contact = [shop.info?.address, shop.info?.phone, shop.info?.email].filter(Boolean);
  const legal = shop.info?.legal;
  const facts = legal ? legalFacts(legal) : [];
  return (
    <footer className="border-t bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-4 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">{legal?.legalName ?? shop.name}</p>
        {contact.length > 0 ? <p>{contact.join(" · ")}</p> : null}
        {facts.length > 0 ? (
          <p>{facts.map((fact) => `${fact.label} ${fact.value}`).join(" · ")}</p>
        ) : null}
        <p>Prices in taka (৳), VAT included.</p>
        <p>
          <Link href="/policies" className="underline hover:text-foreground">
            Returns, refunds and delivery terms
          </Link>
          {" · "}
          <Link href="/membership" className="underline hover:text-foreground">
            Membership levels
          </Link>
        </p>
      </div>
    </footer>
  );
}
