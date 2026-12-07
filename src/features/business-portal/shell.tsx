"use client";

import { BUYER_ROLE_LABELS, type PortalMeDto } from "@supershop/shared";
import {
  BookText,
  Building2,
  ClipboardList,
  FileText,
  LogOut,
  ReceiptText,
  ShoppingCart,
  Truck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/features/auth/api";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useBuyer } from "./api";
import { buyerCan, type BuyerCan } from "./model";

export const PORTAL_ROOT = "/b2b";
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

/** The portal's sections, as far as the buyer's role goes (B2B-03). */
export function businessNav(can: BuyerCan): NavItem[] {
  return [
    ...(can.order ? [{ href: PORTAL_ROOT, label: "Quick order", icon: ShoppingCart }] : []),
    { href: `${PORTAL_ROOT}/orders`, label: "Orders", icon: ClipboardList },
    { href: `${PORTAL_ROOT}/quotes`, label: "Quotes", icon: FileText },
    { href: `${PORTAL_ROOT}/challans`, label: "Deliveries", icon: Truck },
    ...(can.finance
      ? [
          { href: `${PORTAL_ROOT}/invoices`, label: "Invoices", icon: ReceiptText },
          { href: `${PORTAL_ROOT}/statement`, label: "Statement", icon: BookText },
        ]
      : []),
  ];
}

function isCurrent(href: string, pathname: string): boolean {
  return href === PORTAL_ROOT
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

const BuyerContext = createContext<PortalMeDto | null>(null);

/** The signed-in buyer and their company (inside the business portal only). */
export function useBuyerContext(): PortalMeDto {
  const me = useContext(BuyerContext);
  if (!me) throw new Error("useBuyerContext outside the business portal");
  return me;
}

/** B2B-03: the business portal's frame — the company, the buyer and the sections. */
export function BusinessShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useBuyer();
  const logout = useLogout();
  const expired = me.error instanceof ApiError && me.error.status === HTTP_UNAUTHORIZED;
  const notBuyer = me.error instanceof ApiError && me.error.status === HTTP_FORBIDDEN;
  useEffect(() => {
    if (expired) router.replace(`${PORTAL_ROOT}/sign-in?next=${encodeURIComponent(pathname)}`);
  }, [expired, pathname, router]);

  if (me.isPending || expired)
    return (
      <div className="mx-auto w-full max-w-6xl p-4">
        <PageSkeleton rows={4} />
      </div>
    );
  if (notBuyer)
    return (
      <div className="mx-auto w-full max-w-md p-4">
        <EmptyState
          icon={Building2}
          as="h1"
          title="This is the business portal"
          description="It is for the buyers a company registered with the shop. Staff find business customers under Business sales; shoppers use the shop."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline">
                <Link href="/">Open the shop</Link>
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  logout.mutate(undefined, {
                    onSettled: () => router.replace(`${PORTAL_ROOT}/sign-in`),
                  })
                }
              >
                <LogOut aria-hidden />
                Sign out
              </Button>
            </div>
          }
        />
      </div>
    );
  if (me.isError)
    return (
      <div className="mx-auto w-full max-w-md p-4">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  const nav = businessNav(buyerCan(me.data.buyer.role));
  return (
    <BuyerContext.Provider value={me.data}>
      <div className="flex min-h-dvh flex-col bg-muted/30">
        <header className="border-b bg-background">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">Business portal</span>
              <span className="truncate font-semibold">{me.data.company.legalName}</span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-sm text-muted-foreground sm:inline">
                {me.data.buyer.name} · {BUYER_ROLE_LABELS[me.data.buyer.role]}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={logout.isPending}
                onClick={() =>
                  logout.mutate(undefined, {
                    onSettled: () => router.replace(`${PORTAL_ROOT}/sign-in`),
                  })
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
        <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6">
          {children}
        </main>
      </div>
    </BuyerContext.Provider>
  );
}

/** A section the buyer's role does not include. */
export function BuyerAllowed({
  allowed,
  children,
}: {
  allowed: (can: BuyerCan) => boolean;
  children: ReactNode;
}) {
  const me = useBuyerContext();
  if (allowed(buyerCan(me.buyer.role))) return <>{children}</>;
  return (
    <EmptyState
      icon={Building2}
      title="Not for your role"
      description="Your company's buyer role does not include this. Ask the shop to change your role."
    />
  );
}
