"use client";

import { keys } from "./promotions";
import {
  couponCodeSchema,
  paisa,
  uuidv7,
  type CouponDto,
  type Paisa,
  type PromotionDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, TicketPercent } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { fromLocalInput, toLocalInput } from "./promotion-model";

function CouponDialog({
  promotion,
  coupon,
  onClose,
}: {
  promotion: PromotionDto;
  coupon: CouponDto | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [id] = useState(() => uuidv7());
  const [code, setCode] = useState(coupon?.code ?? "");
  const [maxUses, setMaxUses] = useState(coupon?.maxUses ? String(coupon.maxUses) : "");
  const [perCustomer, setPerCustomer] = useState(
    coupon?.maxUsesPerCustomer ? String(coupon.maxUsesPerCustomer) : "",
  );
  const [minBill, setMinBill] = useState<Paisa | null>(
    coupon && coupon.minBillPaisa > 0 ? paisa(coupon.minBillPaisa) : null,
  );
  const [from, setFrom] = useState(coupon?.validFrom ? toLocalInput(coupon.validFrom) : "");
  const [to, setTo] = useState(coupon?.validTo ? toLocalInput(coupon.validTo) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      coupon
        ? api.patch<CouponDto>(`/coupons/${coupon.id}`, body)
        : api.post<CouponDto>("/coupons", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        const parsed = couponCodeSchema.safeParse(code);
        if (!coupon && !parsed.success)
          problems.code = parsed.error.issues[0]?.message ?? "Check the code";
        setErrors(problems);
        if (Object.keys(problems).length > 0) return;
        const body = {
          maxUses: maxUses ? Number(maxUses) : null,
          maxUsesPerCustomer: perCustomer ? Number(perCustomer) : null,
          minBillPaisa: minBill ?? 0,
          validFrom: fromLocalInput(from),
          validTo: fromLocalInput(to),
        };
        save
          .mutateAsync(
            coupon
              ? { ...body, ifUnmodifiedSince: coupon.updatedAt }
              : {
                  id,
                  code: parsed.success ? parsed.data : code,
                  promotionId: promotion.id,
                  customerId: null,
                  ...body,
                },
          )
          .then(
            () => {
              toast.success(coupon ? "Coupon saved" : "Coupon added");
              onClose();
            },
            (error: unknown) => setFormError(errorMessage(error)),
          );
      }}
    >
      <DialogHeader>
        <DialogTitle>{coupon ? `Edit ${coupon.code}` : "Add coupon"}</DialogTitle>
        <DialogDescription>
          A code the customer gives at the till to get “{promotion.name}”.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="coupon-code" label="Code" required error={errors.code}>
        <Input
          id="coupon-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          maxLength={30}
          className="font-mono uppercase"
          disabled={coupon !== null}
          autoFocus
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="coupon-uses" label="Uses in all">
          <Input
            id="coupon-uses"
            inputMode="numeric"
            value={maxUses}
            onChange={(event) => setMaxUses(event.target.value.replace(/\D/g, "").slice(0, 9))}
            className="text-right tabular-nums"
          />
        </Field>
        <Field id="coupon-per-customer" label="Per customer">
          <Input
            id="coupon-per-customer"
            inputMode="numeric"
            value={perCustomer}
            onChange={(event) => setPerCustomer(event.target.value.replace(/\D/g, "").slice(0, 5))}
            className="text-right tabular-nums"
          />
        </Field>
        <Field id="coupon-min" label="Bill of at least">
          <MoneyInput id="coupon-min" value={minBill} onChange={setMinBill} />
        </Field>
        <Field id="coupon-from" label="Valid from">
          <Input
            id="coupon-from"
            type="datetime-local"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field id="coupon-to" label="Valid until">
          <Input
            id="coupon-to"
            type="datetime-local"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : "Save coupon"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function Coupons({ promotion }: { promotion: PromotionDto }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<CouponDto | "new" | null>(null);
  const [shown, setShown] = useState<CouponDto | "new" | null>(null);
  if (editing !== null && editing !== shown) setShown(editing);
  const coupons = useQuery({
    queryKey: keys.coupons(promotion.id),
    queryFn: () =>
      api.list<CouponDto>("/coupons", {
        query: { promotionId: promotion.id, status: "all", pageSize: 100 },
      }),
  });
  const toggle = useMutation({
    mutationFn: (coupon: CouponDto) =>
      api.patch(`/coupons/${coupon.id}`, {
        isActive: !coupon.isActive,
        ifUnmodifiedSince: coupon.updatedAt,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const canManage = can("coupon.manage") && promotion.status !== "ended";
  return (
    <div className="flex flex-col gap-3">
      {!promotion.couponOnly ? (
        <Alert tone="info" title="Not a coupon promotion">
          It applies without a code. Switch on “Only with a coupon code” in the promotion to give it
          through coupons.
        </Alert>
      ) : canManage ? (
        <Button className="self-start" onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          Add coupon
        </Button>
      ) : null}
      {coupons.isPending ? (
        <PageSkeleton />
      ) : coupons.isError ? (
        <ErrorState error={coupons.error} onRetry={() => void coupons.refetch()} />
      ) : coupons.data.data.length === 0 ? (
        <EmptyState
          icon={TicketPercent}
          title="No coupons"
          description="Codes you add are listed here with how often they were used."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Coupons</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead>Valid</TableHead>
                <TableHead>Status</TableHead>
                {canManage ? <TableHead className="sr-only">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {coupons.data.data.map((coupon) => (
                <TableRow key={coupon.id}>
                  <TableCell className="font-mono font-medium">{coupon.code}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {coupon.usedCount}
                    {coupon.maxUses ? ` / ${coupon.maxUses}` : ""}
                  </TableCell>
                  <TableCell className="text-sm">
                    {coupon.validFrom || coupon.validTo
                      ? `${coupon.validFrom ? formatDateTime(coupon.validFrom) : "now"} – ${coupon.validTo ? formatDateTime(coupon.validTo) : "the end"}`
                      : "While the promotion runs"}
                    {coupon.minBillPaisa > 0 ? (
                      <span className="block text-xs text-muted-foreground">
                        Bills from <Money value={paisa(coupon.minBillPaisa)} />
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={coupon.isActive ? "active" : "inactive"} />
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(coupon)}>
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={toggle.isPending}
                        onClick={() => toggle.mutate(coupon)}
                      >
                        {coupon.isActive ? "Switch off" : "Switch on"}
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {shown ? (
            <CouponDialog
              key={shown === "new" ? "new" : shown.id}
              promotion={promotion}
              coupon={shown === "new" ? null : shown}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
