"use client";

import {
  BadgeCheck,
  BadgeDollarSign,
  Megaphone,
  BadgePercent,
  CalendarCheck,
  CalendarRange,
  Gauge,
  HandCoins,
  TrendingUp,
  PackagePlus,
  Tags,
  Scissors,
  ShieldCheck,
  BookText,
  CalendarClock,
  ClipboardList,
  FileBadge2,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  PackageOpen,
  PackageSearch,
  ReceiptText,
  Truck,
  Undo2,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useLogout, useMe } from "@/features/auth/api";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { usePortalSupplier } from "./api";

export interface PortalNavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

/**
 * The portal's sections; products and sell-through only when the shop shares stock and sales
 * (SUP-06, SUP-11), the forecast only when it shares that (SUP-18), consignment unless the
 * supplier is known not to consign (SRM-09), and each section only for a portal user whose role
 * allows it (AUTH-12: sales, accounts and the main user).
 */
export function portalNav(
  showStock: boolean,
  isConsignment: boolean | undefined = undefined,
  can: (permission: string) => boolean = () => true,
  shareForecast = false,
): PortalNavItem[] {
  const insights = can("supplier_portal.insights");
  return [
    { href: "/supplier", label: "Overview", icon: LayoutDashboard },
    { href: "/supplier/orders", label: "Orders", icon: ClipboardList },
    ...(can("supplier_portal.asn")
      ? [
          { href: "/supplier/deliveries", label: "Deliveries", icon: Truck },
          { href: "/supplier/delivery-slots", label: "Delivery slots", icon: CalendarCheck },
        ]
      : []),
    ...(can("supplier_portal.respond")
      ? [
          { href: "/supplier/cost-proposals", label: "Cost changes", icon: Tags },
          { href: "/supplier/product-proposals", label: "New products", icon: PackagePlus },
        ]
      : []),
    { href: "/supplier/bills", label: "Bills", icon: ReceiptText },
    { href: "/supplier/returns", label: "Returns", icon: Undo2 },
    // ADS-02 (D-225): every portal user sees the supplier's ads and their bills.
    { href: "/supplier/ads", label: "Ads", icon: Megaphone },
    { href: "/supplier/ad-bills", label: "Ad bills", icon: BadgeDollarSign },
    ...(can("supplier_portal.finance")
      ? [
          { href: "/supplier/due", label: "Due", icon: CalendarClock },
          { href: "/supplier/invoices", label: "Invoices", icon: FileText },
          { href: "/supplier/payments", label: "Payments", icon: Wallet },
          { href: "/supplier/statement", label: "Statement", icon: BookText },
          { href: "/supplier/deductions", label: "Deductions", icon: Scissors },
          { href: "/supplier/claims", label: "Promotion claims", icon: HandCoins },
          { href: "/supplier/certificates", label: "Tax certificates", icon: BadgeCheck },
        ]
      : []),
    ...(isConsignment === false
      ? []
      : [{ href: "/supplier/consignment", label: "Consignment", icon: PackageOpen }]),
    ...(can("supplier_portal.documents")
      ? [
          { href: "/supplier/documents", label: "Documents", icon: FileBadge2 },
          { href: "/supplier/compliance", label: "Compliance", icon: ShieldCheck },
        ]
      : []),
    ...(showStock ? [{ href: "/supplier/products", label: "Products", icon: PackageSearch }] : []),
    ...(showStock && insights
      ? [{ href: "/supplier/sell-through", label: "Sell-through", icon: TrendingUp }]
      : []),
    ...(insights
      ? [
          { href: "/supplier/promotions", label: "Promotions", icon: BadgePercent },
          { href: "/supplier/scorecard", label: "Scorecard", icon: Gauge },
        ]
      : []),
    ...(shareForecast && insights
      ? [{ href: "/supplier/forecast", label: "Forecast", icon: CalendarRange }]
      : []),
    ...(can("supplier_portal.users")
      ? [{ href: "/supplier/users", label: "Users", icon: UsersRound }]
      : []),
  ];
}

/** Whether the signed-in portal user's role allows something (AUTH-12). */
export function usePortalCan(): (permission: string) => boolean {
  const me = useMe();
  const granted = new Set(me.data?.permissions ?? []);
  return (permission) => granted.has(permission);
}

/** AUTH-12: a portal section the user's role does not include. */
export function PortalAllowed({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const me = useMe();
  if (me.isPending) return <PageSkeleton rows={3} />;
  if (me.data?.permissions.includes(permission)) return <>{children}</>;
  return (
    <EmptyState
      icon={Lock}
      title="Not for your account"
      description="Your role at the supplier does not include this. The supplier's main user can change it."
    />
  );
}

/** The nav entry a path belongs to: the overview only for itself, others for their sub-pages. */
export function isCurrent(href: string, pathname: string): boolean {
  return href === "/supplier"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** AUTH-05, SUP-01…06: the supplier portal's frame — who is signed in and the sections. */
export function SupplierShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const supplier = usePortalSupplier();
  const logout = useLogout();
  const expired =
    (me.error instanceof ApiError && me.error.status === 401) ||
    (supplier.error instanceof ApiError && supplier.error.status === 401);
  const mustChange = me.data?.user.mustChangePassword === true;
  useEffect(() => {
    if (expired) router.replace(`/supplier/login?next=${encodeURIComponent(pathname)}`);
    else if (mustChange)
      router.replace(`/supplier/change-password?next=${encodeURIComponent(pathname)}`);
  }, [expired, mustChange, pathname, router]);

  if (me.isPending || expired || mustChange)
    return (
      <div className="mx-auto w-full max-w-6xl p-4">
        <PageSkeleton rows={4} />
      </div>
    );
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  if (me.data.user.type !== "supplier")
    return (
      <div className="mx-auto w-full max-w-md p-4">
        <EmptyState
          icon={Truck}
          title="This is the supplier portal"
          description="You are signed in as shop staff. Suppliers' orders and payments are in the back office."
          action={
            <Button asChild>
              <Link href="/suppliers">Open suppliers</Link>
            </Button>
          }
        />
      </div>
    );
  const permissions = new Set(me.data.permissions);
  const nav = portalNav(
    supplier.data?.showStock ?? false,
    supplier.data?.isConsignment,
    (permission) => permissions.has(permission),
    supplier.data?.shareForecast ?? false,
  );
  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-xs text-muted-foreground">
              {me.data.business.name} · supplier portal
            </span>
            <span className="truncate font-semibold">
              {supplier.data?.name ?? me.data.user.name}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {me.data.user.name}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={logout.isPending}
              onClick={() =>
                logout.mutate(undefined, { onSettled: () => router.replace("/supplier/login") })
              }
            >
              <LogOut aria-hidden />
              Sign out
            </Button>
          </div>
        </div>
        <nav aria-label="Portal" className="mx-auto w-full max-w-6xl overflow-x-auto px-4">
          <ul className="flex w-max gap-1">
            {nav.map((item) => {
              const current = isCurrent(item.href, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring",
                      current
                        ? "border-primary font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-4" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6">
        {supplier.isError && !expired ? (
          <ErrorState error={supplier.error} onRetry={() => void supplier.refetch()} />
        ) : (
          children
        )}
      </main>
    </div>
  );
}
