"use client";

import {
  lineAmount,
  milliQty,
  paisa,
  SUBSTITUTION_PREFERENCE_LABELS,
  SUBSTITUTION_PREFERENCES,
  type StoreCartDto,
  type SubstitutionPreference,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarSync, Package, ShoppingCart, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Money } from "@/components/money";
import { EmptyState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { storeApi, storeKeys } from "./api";
import { BranchGate } from "./catalog";
import type { StoreItem } from "./model";
import { QtyStepper } from "./product-card";
import { useStore, type CartEntry } from "./store-state";

/** A cart line as the stepper needs it, with the server's stock when it is known. */
export function itemOfEntry(
  entry: CartEntry,
  server: StoreCartDto["lines"][number] | undefined,
): StoreItem {
  const stock = server?.stock.state ?? "in_stock";
  return {
    variantId: entry.variantId,
    slug: entry.slug,
    name: entry.name,
    unitLabel: entry.unitLabel,
    saleType: entry.saleType,
    pricePaisa: server?.unitPricePaisa ?? entry.pricePaisa,
    mrpPaisa: null,
    imageUrl: entry.imageUrl,
    stock,
    maxQtyMilli: stock === "low" ? (server?.stock.availableMilli ?? null) : null,
    blockedReason: null,
  };
}

/** The lines the server says cannot be bought now, by variant. */
export function unavailableLines(cart: StoreCartDto | undefined): ReadonlySet<string> {
  return new Set(
    (cart?.lines ?? []).filter((line) => !line.available).map((line) => line.variantId),
  );
}

/** ONL-02: the cart — quantities, what is unavailable, and on to checkout. */
export function StoreCartPage() {
  return (
    <BranchGate>
      <Cart />
    </BranchGate>
  );
}

function Cart() {
  const store = useStore();
  const server = useQuery({
    queryKey: storeKeys.cart,
    queryFn: storeApi.cart,
    enabled: store.customer !== null,
  });
  const unavailable = unavailableLines(server.data);
  const serverLine = (variantId: string) =>
    server.data?.lines.find((line) => line.variantId === variantId);

  if (store.cart.lines.length === 0)
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Your cart</h1>
        <EmptyState
          icon={ShoppingCart}
          title="Your cart is empty"
          description="Add products from the shop; they stay here until you order."
          action={
            <Button asChild>
              <Link href="/">Start shopping</Link>
            </Button>
          }
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Your cart</h1>
        <p className="text-sm text-muted-foreground">From {store.branch?.name}</p>
      </div>
      {store.syncError ? (
        <Alert tone="warning" title="Your cart could not be saved">
          {errorMessage(store.syncError)} It is kept on this device; try again in a moment.
        </Alert>
      ) : null}
      {unavailable.size > 0 ? (
        <Alert tone="warning" title="Some items cannot be ordered now">
          Remove them or lower the quantity before checkout.
        </Alert>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y">
              {store.cart.lines.map((entry) => {
                const item = itemOfEntry(entry, serverLine(entry.variantId));
                const amount = lineAmount(paisa(item.pricePaisa), milliQty(entry.qtyMilli));
                const blocked = unavailable.has(entry.variantId);
                return (
                  <li key={entry.variantId} className="flex gap-3 p-4">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-md border bg-muted">
                      {entry.imageUrl ? (
                        <Image
                          src={entry.imageUrl}
                          alt=""
                          fill
                          unoptimized
                          sizes="64px"
                          className="object-contain"
                        />
                      ) : (
                        <Package
                          className="absolute inset-0 m-auto size-6 text-muted-foreground"
                          aria-hidden
                        />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          {entry.slug ? (
                            <Link
                              href={`/p/${entry.slug}`}
                              className="text-sm font-medium break-words hover:underline"
                            >
                              {entry.name}
                            </Link>
                          ) : (
                            <span className="text-sm font-medium break-words">{entry.name}</span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            <Money value={paisa(item.pricePaisa)} /> {entry.unitLabel}
                          </span>
                          {blocked ? (
                            <span className="text-xs font-medium text-destructive-strong">
                              Not available now
                            </span>
                          ) : item.stock === "low" ? (
                            <span className="text-xs text-warning-strong">Only a few left</span>
                          ) : null}
                        </div>
                        <span className="font-semibold tabular-nums">
                          <Money value={amount} />
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-40">
                          <QtyStepper
                            item={blocked ? { ...item, stock: "in_stock" } : item}
                            qtyMilli={entry.qtyMilli}
                            onChange={(qty) => store.setQty(item, qty)}
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${entry.name}`}
                          onClick={() => store.setQty(item, 0)}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`sub-${entry.variantId}`}
                          className="text-xs text-muted-foreground"
                        >
                          If it runs out
                        </label>
                        <div className="w-full sm:w-64">
                          <SelectControl
                            id={`sub-${entry.variantId}`}
                            value={entry.substitution ?? ""}
                            onChange={(value) =>
                              store.setSubstitution(
                                entry.variantId,
                                value === "" ? null : (value as SubstitutionPreference),
                              )
                            }
                            placeholder="As chosen at checkout"
                            noneLabel="As chosen at checkout"
                            options={SUBSTITUTION_PREFERENCES.map((value) => ({
                              value,
                              label: SUBSTITUTION_PREFERENCE_LABELS[value],
                            }))}
                          />
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="text-base">Summary</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-muted-foreground">
                {store.count} item{store.count === 1 ? "" : "s"}
              </span>
              <span className="text-lg font-semibold tabular-nums">
                <Money value={paisa(server.data?.subtotalPaisa ?? store.subtotalPaisa)} />
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Offers, coupons, points and the delivery fee are worked out at checkout. Prices
              include VAT.
            </p>
            <Button asChild size="lg" disabled={unavailable.size > 0}>
              <Link
                href="/checkout"
                aria-disabled={unavailable.size > 0 ? true : undefined}
                onClick={(event) => {
                  if (unavailable.size > 0) event.preventDefault();
                }}
              >
                {store.customer ? "Checkout" : "Sign in and checkout"}
              </Link>
            </Button>
            {/* ONL-17: the same basket placed for the customer every week or month. */}
            <Button variant="outline" asChild>
              <Link href="/my-account/schedules/new">
                <CalendarSync aria-hidden />
                Order these regularly
              </Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/">Keep shopping</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
