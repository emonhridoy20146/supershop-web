"use client";

import {
  formatBdPhone,
  ORDER_STATUS_LABELS,
  paisa,
  pointsWorthPaisa,
  type OrderStatus,
} from "@supershop/shared";
import { ChevronRight, LogOut, Package, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateTime } from "@/lib/format";
import { useMyOrders, useStoreAccount } from "./api";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLogout, useMe } from "@/features/auth/api";
import { ApiError } from "@/lib/api";
import { MySchedules } from "@/features/schedules/customer";
import { MyTickets } from "@/features/service/customer";
import { MembershipCard } from "./membership";
import { DuesLink } from "./my-dues";
import { PrivacyLink } from "./my-consents";

/** AUTH-04: the signed-in customer's own details, and signing out. */
export function MyAccount() {
  const router = useRouter();
  const me = useMe();
  const logout = useLogout();
  const expired = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (expired) router.replace("/sign-in?next=/my-account");
  }, [expired, router]);

  if (me.isPending || expired) return <PageSkeleton rows={3} />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  const customer = me.data.customer ?? null;
  if (me.data.user.type !== "customer" || !customer)
    return (
      <EmptyState
        icon={UserRound}
        title="This page is for customers"
        description="You are signed in as staff. The back office has your own account."
        action={
          <Button asChild>
            <Link href="/dashboard">Open the back office</Link>
          </Button>
        }
      />
    );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Hello, {customer.name}</h1>
        <p className="text-sm text-muted-foreground">Your account at {me.data.business.name}.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-medium">{customer.name}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Mobile</dt>
              <dd className="font-medium">
                {customer.phone ? formatBdPhone(customer.phone) : "—"}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Customer number</dt>
              <dd className="font-mono font-medium">{customer.code}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Balances />
      <DuesLink />
      <MyOrders />
      <MySchedules />
      <MyTickets />
      <PrivacyLink />
      <Button
        variant="outline"
        className="self-start"
        disabled={logout.isPending}
        aria-busy={logout.isPending}
        onClick={() => logout.mutate(undefined, { onSettled: () => router.replace("/sign-in") })}
      >
        <LogOut aria-hidden />
        Sign out
      </Button>
    </div>
  );
}

/** How an order's status reads in the list: done, stopped, or still moving. */
export function orderTone(status: OrderStatus): "success" | "neutral" | "info" {
  if (status === "delivered") return "success";
  if (status === "cancelled" || status === "returned") return "neutral";
  return "info";
}

/** ONL-02: the customer's orders, newest first, each opening its page. */
function MyOrders() {
  const [page, setPage] = useState(1);
  const orders = useMyOrders(page, true);
  const total = orders.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 10));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your orders</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {orders.isPending ? (
          <div className="p-4">
            <PageSkeleton rows={3} />
          </div>
        ) : orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : orders.data.data.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No orders yet"
            description="What you order online appears here, with where it is."
            action={
              <Button asChild>
                <Link href="/">Start shopping</Link>
              </Button>
            }
          />
        ) : (
          <>
            <ul className="divide-y">
              {orders.data.data.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/orders/${order.id}`}
                    className="flex items-center gap-3 px-6 py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-mono text-sm font-medium">{order.number}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(order.placedAt)} · {order.items.length} item
                        {order.items.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className="text-sm font-semibold tabular-nums">
                        <Money value={paisa(order.totalPaisa)} />
                      </span>
                      <Badge tone={orderTone(order.status)}>
                        {ORDER_STATUS_LABELS[order.status]}
                      </Badge>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
            {pages > 1 ? (
              <nav
                aria-label="Order pages"
                className="flex items-center justify-between gap-2 border-t px-6 py-3 text-sm"
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Newer
                </Button>
                <span className="text-muted-foreground">
                  Page {page} of {pages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  Older
                </Button>
              </nav>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** CUS-03, ONL-11: the customer's points and, for an approved credit customer, the account. */
function Balances() {
  const account = useStoreAccount(true);
  if (account.isPending) return <PageSkeleton rows={2} />;
  if (account.isError)
    return <ErrorState error={account.error} onRetry={() => void account.refetch()} />;
  const { points, credit, membership } = account.data;
  if (!points.enabled && !credit && !membership?.enabled) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {membership?.enabled ? <MembershipCard membership={membership} /> : null}
      {points.enabled ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Points</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <p>
              <span className="text-2xl font-semibold tabular-nums">{points.balance}</span> points
              {points.redeemValuePaisa > 0 && points.balance > 0 ? (
                <span className="text-muted-foreground">
                  {" "}
                  (worth{" "}
                  <Money value={paisa(pointsWorthPaisa(points.balance, points.redeemValuePaisa))} />
                  )
                </span>
              ) : null}
            </p>
            {points.expiringSoon > 0 && points.nextExpiryOn ? (
              <p className="text-warning-strong">
                {points.expiringSoon} expire on {formatDate(points.nextExpiryOn)}
              </p>
            ) : null}
            <p className="text-muted-foreground">
              Use them at checkout, {points.minRedeemPoints} at a time.
            </p>
          </CardContent>
        </Card>
      ) : null}
      {credit ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Credit account (baki)</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <p>
              You owe{" "}
              <span className="text-2xl font-semibold tabular-nums">
                <Money value={paisa(credit.balancePaisa)} />
              </span>
            </p>
            <p className="text-muted-foreground">
              {credit.onHold ? (
                <span className="text-warning-strong">
                  On hold: pay what is due before ordering on account.
                </span>
              ) : (
                <>
                  <Money value={paisa(credit.availablePaisa)} /> available of{" "}
                  <Money value={paisa(credit.limitPaisa)} />
                </>
              )}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
