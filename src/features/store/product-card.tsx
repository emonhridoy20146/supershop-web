"use client";

import { paisa } from "@supershop/shared";
import { Minus, Package, Plus, ShoppingBasket } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { nextQty, qtyLabel, qtyStep, savingLabel, type StoreItem } from "./model";

/** 05 §10: "Add" until the item is in the cart, then − quantity +. */
export function QtyStepper({
  item,
  qtyMilli,
  pending = false,
  onChange,
}: {
  item: StoreItem;
  qtyMilli: number;
  pending?: boolean;
  onChange: (qtyMilli: number) => void;
}) {
  const step = qtyStep(item.saleType);
  if (item.blockedReason)
    return (
      <Button variant="outline" disabled className="w-full" title={item.blockedReason}>
        Not sold online here
      </Button>
    );
  if (item.stock === "out")
    return (
      <Button variant="outline" disabled className="w-full">
        Out of stock
      </Button>
    );
  if (qtyMilli <= 0)
    return (
      <Button
        className="w-full"
        disabled={pending}
        aria-busy={pending}
        aria-label={`Add ${item.name} to the cart`}
        onClick={() => onChange(nextQty(0, step, item.maxQtyMilli, "up"))}
      >
        <ShoppingBasket aria-hidden />
        Add
      </Button>
    );
  const atMax = item.maxQtyMilli !== null && qtyMilli >= item.maxQtyMilli;
  return (
    <div
      role="group"
      aria-label={`Quantity of ${item.name}`}
      className="flex h-10 items-center justify-between rounded-md border border-primary/40 bg-primary/5"
    >
      <Button
        variant="ghost"
        size="icon"
        disabled={pending}
        aria-label={qtyMilli <= step ? `Remove ${item.name}` : `One less ${item.name}`}
        onClick={() => onChange(nextQty(qtyMilli, step, item.maxQtyMilli, "down"))}
      >
        <Minus aria-hidden />
      </Button>
      <output aria-live="polite" className="min-w-12 text-center font-semibold tabular-nums">
        {qtyLabel(qtyMilli, item.saleType)}
      </output>
      <Button
        variant="ghost"
        size="icon"
        disabled={pending || atMax}
        aria-label={atMax ? `No more ${item.name} available` : `One more ${item.name}`}
        onClick={() => onChange(nextQty(qtyMilli, step, item.maxQtyMilli, "up"))}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  );
}

/** 05 §10: picture, name, unit, price with the MRP struck through, and the stepper. */
export function ProductCard({
  item,
  href,
  qtyMilli,
  pending,
  onChange,
  label,
  onTap,
}: {
  item: StoreItem;
  href: string;
  qtyMilli: number;
  pending?: boolean;
  onChange: (qtyMilli: number) => void;
  /** An ad's mark ("Sponsored"), always shown on the picture (ADS-01, D-224). */
  label?: string;
  /** Told when the shopper opens the product or changes its quantity (an ad's tap). */
  onTap?: () => void;
}) {
  const saving = savingLabel(item.pricePaisa, item.mrpPaisa);
  const change = (qty: number) => {
    onTap?.();
    onChange(qty);
  };
  const titleId = `store-item-${item.variantId}`;
  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col overflow-hidden rounded-lg border bg-card text-card-foreground"
    >
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden
        onClick={onTap}
        className="relative block aspect-square bg-muted"
      >
        {item.imageUrl ? (
          <Image
            src={item.imageUrl}
            alt=""
            fill
            unoptimized
            sizes="(min-width: 1024px) 220px, (min-width: 640px) 33vw, 50vw"
            loading="lazy"
            className={cn("object-contain p-2", item.stock === "out" && "opacity-60")}
          />
        ) : (
          <Package className="absolute inset-0 m-auto size-10 text-muted-foreground" aria-hidden />
        )}
        {saving ? (
          <Badge tone="success" className="absolute top-2 left-2">
            {saving}
          </Badge>
        ) : null}
      </Link>
      {label ? (
        <p className="px-3 pt-2">
          <Badge tone="neutral">{label}</Badge>
        </p>
      ) : null}
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h2 id={titleId} className="line-clamp-2 text-sm leading-snug font-medium">
          <Link
            href={href}
            onClick={onTap}
            className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {item.name}
          </Link>
        </h2>
        <p className="text-xs text-muted-foreground">
          {item.unitLabel}
          {item.stock === "low" ? (
            <span className="text-warning-strong"> · only a few left</span>
          ) : null}
        </p>
        <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
          <span className="font-semibold tabular-nums">
            <Money value={paisa(item.pricePaisa)} />
          </span>
          {saving && item.mrpPaisa !== null ? (
            <s className="text-xs text-muted-foreground tabular-nums">
              <span className="sr-only">MRP </span>
              <Money value={paisa(item.mrpPaisa)} />
            </s>
          ) : null}
        </p>
        <div className="pt-2">
          <QtyStepper item={item} qtyMilli={qtyMilli} pending={pending} onChange={change} />
        </div>
      </div>
    </article>
  );
}

/**
 * A loading card with the real card's blocks and heights (05 §11: no layout shift when the
 * products arrive): square picture, two lines of name, unit, price and the Add button.
 */
export function ProductCardSkeleton() {
  return (
    <div
      aria-hidden
      className="flex flex-col overflow-hidden rounded-lg border bg-card text-card-foreground"
    >
      <Skeleton className="aspect-square w-full rounded-none" />
      <div className="flex flex-1 flex-col gap-1 p-3">
        <Skeleton className="h-9 w-4/5" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-1 h-6 w-1/3" />
        <Skeleton className="mt-2 h-11 w-full sm:h-9" />
      </div>
    </div>
  );
}
