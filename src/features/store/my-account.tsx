"use client";

import { formatBdPhone } from "@supershop/shared";
import { LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLogout, useMe } from "@/features/auth/api";
import { ApiError } from "@/lib/api";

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
