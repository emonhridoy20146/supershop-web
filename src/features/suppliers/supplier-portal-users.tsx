"use client";

import type { SupplierDto } from "@supershop/shared";
import { useQueryClient } from "@tanstack/react-query";
import { UsersRound } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { PortalUsersCard } from "@/features/auth/portal-users";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { queryKeys } from "@/lib/query";
import { useSupplierMutation } from "./api";

const usersKey = (supplierId: string) => ["suppliers", supplierId, "portal-users"] as const;

/** AUTH-05, SUP-06: who at the supplier may sign in to the portal, and what they may see. */
export function SupplierPortalTab({ supplier }: { supplier: SupplierDto }) {
  const { can } = useSession();
  const manage = can("supplier.portal.manage");
  const queryClient = useQueryClient();
  const supplierMutation = useSupplierMutation();

  if (!manage)
    return (
      <EmptyState
        icon={UsersRound}
        title="Portal access is managed by the owner"
        description="Ask for the “Manage supplier portal users” permission to add or change them."
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What the supplier sees</CardTitle>
          <CardDescription>
            Always their orders, bills, returns, payments and statement, at their own prices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-start justify-between gap-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                Share stock and 30-day sales of their products
              </span>
              <span className="text-xs text-muted-foreground">
                All branches together, so they can plan deliveries. Never prices or customers.
              </span>
            </span>
            <Switch
              checked={supplier.portalShowStock}
              disabled={supplierMutation.isPending}
              onCheckedChange={(value) =>
                supplierMutation.mutate(
                  {
                    id: supplier.id,
                    update: { portalShowStock: value, ifUnmodifiedSince: supplier.updatedAt },
                  },
                  {
                    onSuccess: () => {
                      toast.success(value ? "Stock and sales shared" : "Stock and sales hidden");
                      return queryClient.invalidateQueries({
                        queryKey: queryKeys.supplier(supplier.id),
                      });
                    },
                    onError: (error) => toast.error(errorMessage(error)),
                  },
                )
              }
              aria-label="Share stock and 30-day sales"
            />
          </label>
        </CardContent>
      </Card>

      <PortalUsersCard
        path={`/suppliers/${supplier.id}/users`}
        queryKey={usersKey(supplier.id)}
        ownerName={supplier.name}
        portalName="supplier portal"
        loginPath="/supplier/login"
        emptyDescription="Add the supplier's accountant or sales person so they can see orders and payments themselves."
      />
    </div>
  );
}
