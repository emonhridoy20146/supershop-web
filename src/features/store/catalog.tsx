"use client";

import type { StoreCategoryDto, StoreProductCardDto } from "@supershop/shared";
import { ChevronLeft, ChevronRight, MapPin, Store, Tag } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useState, type ReactNode } from "react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { SelectControl } from "@/features/settings/form-controls";
import {
  STORE_PAGE_SIZE,
  useStoreBanners,
  useStoreCategories,
  useStoreHome,
  useStoreRecommendations,
  useStoreProduct,
  useStoreProducts,
} from "./api";
import { CartBar, CategoryNav, ProductGrid } from "./browse";
import { itemOfCard, itemOfProduct, savingLabel, sponsoredQueryOf } from "./model";
import { ProductCard, ProductCardSkeleton, QtyStepper } from "./product-card";
import { SponsoredProducts } from "./sponsored";
import { useStore } from "./store-state";
import { Money } from "@/components/money";
import { paisa } from "@supershop/shared";

export const STORE_SORTS = [
  { value: "name", label: "Name A–Z" },
  { value: "price", label: "Price: low to high" },
  { value: "-price", label: "Price: high to low" },
  { value: "newest", label: "Newest" },
] as const;

/** The categories shown as chips: top level, with something to buy. */
export function topCategories(categories: readonly StoreCategoryDto[]): StoreCategoryDto[] {
  return categories.filter((category) => category.parentId === null && category.productCount > 0);
}

/** A category's sub-categories with products, for the chips inside it. */
export function childCategories(
  categories: readonly StoreCategoryDto[],
  parentId: string,
): StoreCategoryDto[] {
  return categories.filter(
    (category) => category.parentId === parentId && category.productCount > 0,
  );
}

/** "1–24 of 57". */
export function rangeText(page: number, pageSize: number, total: number): string {
  if (total === 0) return "0 products";
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return `${first}–${last} of ${total}`;
}

/** Waits for a branch: shows the choice when several sell online, or why none does. */
export function BranchGate({ children }: { children: ReactNode }) {
  const store = useStore();
  if (store.branchesLoading) return <PageSkeleton rows={4} />;
  if (store.branchesError)
    return <ErrorState error={store.branchesError} onRetry={store.retryBranches} />;
  if (store.branches.length === 0)
    return (
      <EmptyState
        icon={Store}
        title="Online orders are not open yet"
        description="None of our shops takes orders online at the moment. Please visit us in the shop."
      />
    );
  if (!store.branch) return <BranchChoice />;
  return <>{children}</>;
}

/** ONL-03: the shop the order comes from; its prices and stock are shown. */
function BranchChoice() {
  const store = useStore();
  return (
    <section aria-labelledby="choose-shop" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 id="choose-shop" className="text-2xl font-semibold">
          Choose your shop
        </h1>
        <p className="text-sm text-muted-foreground">
          Prices and stock are the shop&apos;s own. You can change it later.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {store.branches.map((branch) => (
          <li key={branch.id}>
            <button
              type="button"
              onClick={() => store.setBranch(branch.id)}
              className="flex w-full flex-col gap-1 rounded-lg border bg-card p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="font-medium">{branch.name}</span>
              {branch.address ? (
                <span className="text-sm text-muted-foreground">{branch.address}</span>
              ) : null}
              <span className="text-xs text-muted-foreground">
                {[branch.zones > 0 ? "Home delivery" : null, branch.pickup ? "Pickup" : null]
                  .filter(Boolean)
                  .join(" · ") || "Orders by phone"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Shopping at Station Road · Change", above the products. */
function BranchLine() {
  const store = useStore();
  const [changing, setChanging] = useState(false);
  if (!store.branch) return null;
  if (changing)
    return (
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
        <p className="text-sm">
          {store.count > 0
            ? "Changing the shop empties your cart: prices and stock differ between shops."
            : "Choose the shop to order from."}
        </p>
        <div className="flex flex-wrap gap-2">
          {store.branches.map((branch) => (
            <Button
              key={branch.id}
              variant={branch.id === store.branch?.id ? "default" : "outline"}
              size="sm"
              onClick={() => {
                store.setBranch(branch.id);
                setChanging(false);
              }}
            >
              {branch.name}
            </Button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setChanging(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
      <MapPin className="size-4" aria-hidden />
      Shopping at <span className="font-medium text-foreground">{store.branch.name}</span>
      {store.branches.length > 1 ? (
        <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setChanging(true)}>
          Change
        </Button>
      ) : null}
    </p>
  );
}

/** ONL-01: the home page and a category page — chips, search results, sort and pages. */
export function StoreBrowse({ categoryId = null }: { categoryId?: string | null }) {
  return (
    <BranchGate>
      <Browse categoryId={categoryId} />
    </BranchGate>
  );
}

function Browse({ categoryId }: { categoryId: string | null }) {
  const store = useStore();
  const [params, setParams] = useQueryStates({
    q: parseAsString.withDefault(""),
    sort: parseAsString.withDefault("name"),
    page: parseAsInteger.withDefault(1),
  });
  const categories = useStoreCategories();
  const all = categories.data ?? [];
  const category = categoryId ? (all.find((entry) => entry.id === categoryId) ?? null) : null;
  const parent = category?.parentId
    ? (all.find((entry) => entry.id === category.parentId) ?? null)
    : null;
  const products = useStoreProducts(
    store.branch
      ? {
          branchId: store.branch.id,
          categoryId: categoryId ?? undefined,
          q: params.q || undefined,
          sort: params.sort,
          page: params.page,
        }
      : null,
  );
  const total = products.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / STORE_PAGE_SIZE));
  const title = params.q ? `Results for “${params.q}”` : (category?.name ?? "All products");
  const chips = categoryId && category ? childCategories(all, category.id) : topCategories(all);

  return (
    <div className="flex flex-col gap-4">
      <BranchLine />
      {categories.isError ? null : (
        <CategoryNav
          categories={chips.map((entry) => ({ slug: entry.id, name: entry.name }))}
          active={null}
          hrefOf={(id) => `/c/${id}`}
          allHref={parent ? `/c/${parent.id}` : "/"}
        />
      )}
      {!categoryId && !params.q && params.page === 1 ? (
        <>
          <HomeBanners />
          <HomeSections />
        </>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="text-xl font-semibold break-words sm:text-2xl">{title}</h1>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {products.isPending ? "Loading…" : rangeText(params.page, STORE_PAGE_SIZE, total)}
          </p>
        </div>
        <div className="w-full sm:w-56">
          <SelectControl
            id="store-sort"
            ariaLabel="Sort products"
            value={params.sort}
            onChange={(value) => void setParams({ sort: value, page: 1 })}
            placeholder="Sort"
            options={STORE_SORTS}
          />
        </div>
      </div>
      <SponsoredProducts
        query={sponsoredQueryOf({
          branchId: store.branch?.id ?? null,
          categoryId,
          q: params.q,
          page: params.page,
        })}
      />
      <ProductGrid
        loading={products.isPending}
        error={products.error}
        onRetry={() => void products.refetch()}
        count={products.data?.data.length ?? 0}
        emptyTitle={params.q ? `No products match “${params.q}”` : "Nothing here yet"}
        emptyDescription={
          params.q
            ? "Try another word, a brand, or browse the categories."
            : "This category has nothing to order online right now."
        }
      >
        {(products.data?.data ?? []).map((card) => {
          const item = itemOfCard(card);
          return (
            <ProductCard
              key={card.productId}
              item={item}
              href={`/p/${card.slug}`}
              qtyMilli={store.qtyOf(item.variantId)}
              onChange={(qty) => store.setQty(item, qty)}
            />
          );
        })}
      </ProductGrid>
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={params.page <= 1}
            onClick={() => void setParams({ page: params.page - 1 })}
          >
            <ChevronLeft aria-hidden />
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {params.page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={params.page >= pages}
            onClick={() => void setParams({ page: params.page + 1 })}
          >
            Next
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
      <CartBar count={store.count} totalPaisa={store.subtotalPaisa} href="/cart" />
    </div>
  );
}

/** ONL-01: one product — pictures, its SKUs, price and MRP, stock, offers and description. */
export function StoreProductPage({ slug }: { slug: string }) {
  return (
    <BranchGate>
      <ProductDetail slug={slug} />
    </BranchGate>
  );
}

function ProductDetail({ slug }: { slug: string }) {
  const store = useStore();
  const product = useStoreProduct(slug, store.branch?.id ?? null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [picture, setPicture] = useState(0);
  if (product.isPending)
    return (
      <div className="grid gap-6 md:grid-cols-2" aria-busy="true" aria-label="Loading the product">
        <Skeleton className="aspect-square w-full" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-10 w-40" />
        </div>
      </div>
    );
  if (product.isError)
    return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  const data = product.data;
  const variant = data.variants.find((entry) => entry.id === variantId) ?? data.variants[0];
  if (!variant)
    return (
      <EmptyState
        icon={Store}
        title="Not available online"
        description="This product cannot be ordered online right now."
      />
    );
  const item = itemOfProduct(data, variant);
  const saving = savingLabel(item.pricePaisa, item.mrpPaisa);
  const image = data.images[picture] ?? data.images[0] ?? null;
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/" className="hover:underline">
              Shop
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href={`/c/${data.category.id}`} className="hover:underline">
              {data.category.name}
            </Link>
          </li>
        </ol>
      </nav>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div className="relative aspect-square overflow-hidden rounded-lg border bg-card">
            {image ? (
              <Image
                src={image}
                alt={data.name}
                fill
                unoptimized
                sizes="(min-width: 768px) 50vw, 100vw"
                className="object-contain p-4"
                priority
              />
            ) : (
              <Store
                className="absolute inset-0 m-auto size-16 text-muted-foreground"
                aria-hidden
              />
            )}
          </div>
          {data.images.length > 1 ? (
            <ul className="flex gap-2 overflow-x-auto" aria-label="Pictures">
              {data.images.map((url, index) => (
                <li key={url}>
                  <button
                    type="button"
                    aria-label={`Picture ${index + 1}`}
                    aria-pressed={index === picture}
                    onClick={() => setPicture(index)}
                    className="relative block size-16 overflow-hidden rounded-md border bg-card aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/40"
                  >
                    <Image
                      src={url}
                      alt=""
                      fill
                      unoptimized
                      sizes="64px"
                      className="object-contain"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            {data.brand ? <p className="text-sm text-muted-foreground">{data.brand.name}</p> : null}
            <h1 className="text-2xl font-semibold break-words">{data.name}</h1>
            <p className="text-sm text-muted-foreground">{item.unitLabel}</p>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-2xl font-semibold tabular-nums">
              <Money value={paisa(item.pricePaisa)} />
            </span>
            {saving && item.mrpPaisa !== null ? (
              <>
                <s className="text-muted-foreground tabular-nums">
                  <span className="sr-only">MRP </span>
                  <Money value={paisa(item.mrpPaisa)} />
                </s>
                <Badge tone="success">{saving}</Badge>
              </>
            ) : item.mrpPaisa !== null ? (
              <span className="text-xs text-muted-foreground">MRP</span>
            ) : null}
          </div>
          {data.offers.length > 0 ? (
            <ul className="flex flex-col gap-1" aria-label="Offers">
              {data.offers.map((offer) => (
                <li key={offer} className="flex items-center gap-2 text-sm text-success-strong">
                  <Tag className="size-4" aria-hidden />
                  {offer}
                </li>
              ))}
            </ul>
          ) : null}
          {data.variants.length > 1 ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium" id="variant-label">
                Choose
              </span>
              <div
                className="flex flex-wrap gap-2"
                role="radiogroup"
                aria-labelledby="variant-label"
              >
                {data.variants.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="radio"
                    aria-checked={entry.id === variant.id}
                    onClick={() => setVariantId(entry.id)}
                    className="rounded-md border px-3 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-checked:border-primary aria-checked:bg-primary/10"
                  >
                    {entry.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <p className="text-sm">
            {item.blockedReason ? (
              <span className="text-destructive-strong">{item.blockedReason}</span>
            ) : item.stock === "out" ? (
              <span className="text-destructive-strong">Out of stock at {store.branch?.name}</span>
            ) : item.stock === "low" ? (
              <span className="text-warning-strong">Only a few left</span>
            ) : (
              <span className="text-success-strong">In stock at {store.branch?.name}</span>
            )}
          </p>
          <div className="max-w-xs">
            <QtyStepper
              item={item}
              qtyMilli={store.qtyOf(item.variantId)}
              onChange={(qty) => store.setQty(item, qty)}
            />
          </div>
          {data.description ? (
            <section aria-labelledby="about" className="flex flex-col gap-1 border-t pt-4">
              <h2 id="about" className="text-base font-semibold">
                About this product
              </h2>
              <p className="text-sm whitespace-pre-line text-muted-foreground">
                {data.description}
              </p>
            </section>
          ) : null}
        </div>
      </div>
      <BoughtTogether productId={data.productId} />
      <CartBar count={store.count} totalPaisa={store.subtotalPaisa} href="/cart" />
    </div>
  );
}

/** ONL-13: the home page's banners, side by side and swiped on a phone. */
function HomeBanners() {
  const banners = useStoreBanners();
  const list = banners.data ?? [];
  if (list.length === 0) return null;
  return (
    <section aria-label="Offers" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex snap-x snap-mandatory gap-3">
        {list.map((banner) => {
          const picture = (
            <span className="relative block aspect-[2/1] w-[85vw] max-w-3xl overflow-hidden rounded-lg border bg-muted sm:aspect-[3/1]">
              <Image
                src={banner.imageUrl}
                alt={banner.title}
                fill
                unoptimized
                sizes="(min-width: 768px) 768px, 85vw"
                className="object-cover"
              />
            </span>
          );
          return (
            <li key={banner.id} className="shrink-0 snap-start">
              {banner.link ? (
                <a
                  href={banner.link}
                  {...(banner.link.startsWith("https://")
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {picture}
                </a>
              ) : (
                picture
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A row of product cards that scrolls sideways (featured, buy again, bought together). */
function ProductRow({
  id,
  title,
  cards,
}: {
  id: string;
  title: string;
  cards: readonly StoreProductCardDto[];
}) {
  const store = useStore();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      <div className="relative -mx-4 overflow-x-auto px-4 pb-1">
        <ul className="flex gap-3">
          {cards.map((card) => {
            const item = itemOfCard(card);
            return (
              <li key={card.productId} className="w-40 shrink-0 sm:w-48">
                <ProductCard
                  item={item}
                  href={`/p/${card.slug}`}
                  qtyMilli={store.qtyOf(item.variantId)}
                  onChange={(qty) => store.setQty(item, qty)}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** How many cards a loading row shows. */
const ROW_SKELETONS = 4;

/**
 * ONL-13, ONL-16 (D-172): the home page's rows — for a signed-in customer "Buy again" and
 * "Picked for you" first, then popular at this shop and featured.
 */
function HomeSections() {
  const store = useStore();
  const home = useStoreHome(store.branch?.id ?? null, store.customer !== null);
  if (home.isPending)
    // Shaped like one ProductRow, so the products below do not move when it arrives (05 §11).
    return (
      <div
        className="flex min-w-0 flex-col gap-2"
        aria-busy="true"
        aria-label="Loading suggestions"
      >
        <Skeleton className="h-7 w-48" />
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 pb-1">
          {Array.from({ length: ROW_SKELETONS }, (_, index) => (
            <div key={index} className="w-40 shrink-0 sm:w-48">
              <ProductCardSkeleton />
            </div>
          ))}
        </div>
      </div>
    );
  if (home.isError)
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        Suggestions did not load.
        <Button variant="outline" size="sm" onClick={() => void home.refetch()}>
          Try again
        </Button>
      </p>
    );
  return (
    <>
      {home.data.sections.map((section) => (
        <ProductRow
          key={section.key}
          id={`home-${section.key}`}
          title={section.title}
          cards={section.products}
        />
      ))}
    </>
  );
}

/** ONL-16 (D-172): what other shoppers bought with this product here. */
function BoughtTogether({ productId }: { productId: string }) {
  const store = useStore();
  const together = useStoreRecommendations(store.branch?.id ?? null, productId);
  const cards = together.data ?? [];
  if (cards.length === 0) return null;
  return <ProductRow id="bought-together" title="Frequently bought together" cards={cards} />;
}
