"use client";

import type { StoreSponsoredItemDto } from "@supershop/shared";
import { storeApi, useStoreSponsored, type SponsoredQuery } from "./api";
import { itemOfCard } from "./model";
import { ProductCard } from "./product-card";
import { useStore } from "./store-state";

/**
 * ADS-01 (D-224): sponsored products on a search, category or home page. Each is marked with
 * the label the server sends ("Sponsored"). A tap (opening it, or adding it) is reported once per
 * view the server counted; the server ignores any other.
 */

const tapped = new Set<string>();

/** Reports a tap once per view; a failed report is not the shopper's problem. */
export async function reportTap(item: Pick<StoreSponsoredItemDto, "impressionId">): Promise<void> {
  if (tapped.has(item.impressionId)) return;
  tapped.add(item.impressionId);
  try {
    await storeApi.adTap(item.impressionId, new Date().toISOString());
  } catch {
    // The tap goes uncounted; the shopper carries on.
  }
}

/** Nothing while loading, on an error or with no ad: the page's own products come first. */
export function SponsoredProducts({ query }: { query: SponsoredQuery | null }) {
  const store = useStore();
  const sponsored = useStoreSponsored(query);
  const items = sponsored.data ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="store-sponsored" className="flex min-w-0 flex-col gap-2">
      <h2 id="store-sponsored" className="text-sm font-medium text-muted-foreground">
        Sponsored
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((entry) => {
          const item = itemOfCard(entry.product);
          return (
            <li key={entry.impressionId}>
              <ProductCard
                item={item}
                href={`/p/${entry.product.slug}`}
                qtyMilli={store.qtyOf(item.variantId)}
                onChange={(qty) => store.setQty(item, qty)}
                label={entry.label}
                onTap={() => void reportTap(entry)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
