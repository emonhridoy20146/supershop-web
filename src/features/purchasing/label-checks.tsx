"use client";

import {
  labelIssues,
  paisa,
  SETTING_DEFINITIONS,
  type GoodsReceiptDto,
  type GoodsReceiptLineDto,
  type LabelCheckDto,
  type ProductDto,
  type SettingDto,
  type VariantDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CircleDashed, ScanText, Settings2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/stock-list";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { purchasingKeys } from "./api";
import {
  businessToday,
  issueText,
  labelBody,
  labelFormOf,
  labelStateOf,
  labelSummary,
  type LabelForm,
} from "./label-model";

const checksKey = (receiptId: string) =>
  [...purchasingKeys.document("receipts", receiptId), "label-checks"] as const;

export function useLabelChecks(receiptId: string) {
  return useQuery({
    queryKey: checksKey(receiptId),
    queryFn: () => api.get<LabelCheckDto[]>(`/goods-receipts/${receiptId}/label-checks`),
  });
}

/** The receiving rules that apply at the receipt's branch; their defaults when not readable. */
function useReceivingRules(branchId: string) {
  const { can } = useSession();
  const settings = useQuery({
    queryKey: queryKeys.settings(branchId),
    queryFn: () => api.get<SettingDto[]>("/settings", { query: { branchId } }),
    enabled: can("settings.view"),
    staleTime: 60_000,
  });
  const value = <K extends keyof typeof SETTING_DEFINITIONS>(key: K) =>
    settings.data?.find((setting) => setting.key === key)?.value ??
    SETTING_DEFINITIONS[key].defaultValue;
  return {
    required: value("purchasing.labelCheckRequired") === true,
    onFailure: value("purchasing.labelNonCompliance") === "block" ? "block" : "quarantine",
    minDaysToExpiry: Number(value("purchasing.minDaysToExpiry")),
    canSee: can("settings.view"),
  } as const;
}

function LabelStateBadge({ check }: { check: LabelCheckDto | undefined }) {
  const state = labelStateOf(check);
  if (state === "unchecked")
    return (
      <Badge tone="neutral">
        <CircleDashed aria-hidden />
        Not checked
      </Badge>
    );
  if (state === "compliant")
    return (
      <Badge tone="success">
        <CircleCheck aria-hidden />
        Label OK
      </Badge>
    );
  const count = check?.issues.length ?? 0;
  return (
    <Badge tone="destructive">
      <CircleAlert aria-hidden />
      {count} problem{count === 1 ? "" : "s"}
    </Badge>
  );
}

/** PUR-12: the label of every receipt line — checked while a draft, read-only once posted. */
export function LabelChecksPanel({ receipt }: { receipt: GoodsReceiptDto }) {
  const { can } = useSession();
  const checks = useLabelChecks(receipt.id);
  const rules = useReceivingRules(receipt.branch.id);
  const [checking, setChecking] = useState<GoodsReceiptLineDto | null>(null);
  const draft = receipt.status === "draft";
  const editable = draft && can("grn.create");

  if (checks.isPending) return <PageSkeleton rows={3} />;
  if (checks.isError)
    return <ErrorState error={checks.error} onRetry={() => void checks.refetch()} />;
  const byItem = new Map(checks.data.map((check) => [check.goodsReceiptItemId, check]));
  const summary = labelSummary(receipt.lines, checks.data);

  return (
    <div className="flex flex-col gap-3">
      {draft ? (
        <Alert
          tone={summary.withIssues > 0 ? "warning" : "info"}
          title={`${summary.checked} of ${summary.total} label${summary.total === 1 ? "" : "s"} checked${
            summary.withIssues > 0 ? ` · ${summary.withIssues} with problems` : ""
          }`}
        >
          {rules.required
            ? "Every line's label must be checked before the receipt is posted. "
            : "Checking labels is optional here, but problems found are acted on at posting. "}
          {rules.onFailure === "block"
            ? "A line with a label problem stops the posting until it is fixed or removed."
            : "Goods with a label problem are posted into quarantine for a quality check."}{" "}
          Goods expiring within {rules.minDaysToExpiry} days count as short-dated.
          {rules.canSee ? (
            <>
              {" "}
              <Link href="/settings/rules#rules-purchasing" className="underline">
                <Settings2 aria-hidden className="mr-1 inline size-3.5" />
                Receiving rules
              </Link>
            </>
          ) : null}
        </Alert>
      ) : checks.data.length === 0 ? (
        <EmptyState
          icon={ScanText}
          title="No labels were checked"
          description="This receipt was posted without label checks."
        />
      ) : null}
      {draft || checks.data.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Label checks">
          {receipt.lines.map((line) => {
            const check = byItem.get(line.id);
            if (!draft && !check) return null;
            return (
              <li key={line.id} className="flex flex-col gap-2 p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium">
                      <span className="text-muted-foreground tabular-nums">{line.lineNo}.</span>{" "}
                      {itemName(line.variant)}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {line.variant.sku}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <LabelStateBadge check={check} />
                    {editable ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setChecking(line)}
                        aria-label={`${check ? "Recheck" : "Check"} the label of line ${line.lineNo}`}
                      >
                        <ScanText aria-hidden />
                        {check ? "Recheck" : "Check label"}
                      </Button>
                    ) : null}
                  </div>
                </div>
                {check ? (
                  <>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-5">
                      <div>
                        <dt className="text-muted-foreground">MRP</dt>
                        <dd>
                          {check.mrpPaisa === null ? "—" : <Money value={paisa(check.mrpPaisa)} />}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Made</dt>
                        <dd>{check.mfgDate ? formatDate(check.mfgDate) : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Expires</dt>
                        <dd>{check.expiryDate ? formatDate(check.expiryDate) : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">BSTI</dt>
                        <dd className="font-mono break-all">{check.bstiNo ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">BFSA</dt>
                        <dd className="font-mono break-all">{check.bfsaNo ?? "—"}</dd>
                      </div>
                    </dl>
                    {check.issues.length > 0 ? (
                      <ul className="flex flex-col gap-0.5 text-xs text-destructive-strong">
                        {check.issues.map((issue) => (
                          <li key={issue}>{issueText(issue)}</li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="text-xs text-muted-foreground">
                      Checked {formatDateTime(check.checkedAt)}
                      {check.checkedBy ? ` by ${check.checkedBy.name}` : ""}
                      {check.note ? ` · ${check.note}` : ""}
                    </p>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <Dialog open={checking !== null} onOpenChange={(open) => (open ? null : setChecking(null))}>
        <DialogContent className="sm:max-w-lg">
          {checking ? (
            <LabelCheckForm
              key={checking.id}
              receipt={receipt}
              line={checking}
              check={byItem.get(checking.id)}
              minDaysToExpiry={rules.minDaysToExpiry}
              onDone={() => setChecking(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The product master the label is compared with; null while it loads or cannot be read. */
function useProductFacts(variantId: string) {
  const variant = useQuery({
    queryKey: ["label-check", "variant", variantId],
    queryFn: () => api.get<VariantDto>(`/variants/${variantId}`),
  });
  const productId = variant.data?.productId ?? null;
  const product = useQuery({
    queryKey: queryKeys.product(productId ?? "none"),
    queryFn: () => api.get<ProductDto>(`/products/${productId ?? ""}`),
    enabled: productId !== null,
  });
  if (!variant.data || !product.data) return null;
  return {
    mrpPaisa: variant.data.mrpPaisa,
    pricePaisa: variant.data.pricePaisa,
    trackExpiry: product.data.trackExpiry,
    bstiLicenceNo: product.data.bstiLicenceNo,
    bfsaNo: product.data.bfsaNo,
    bfsaValidUntil: product.data.bfsaValidUntil,
  };
}

function LabelCheckForm({
  receipt,
  line,
  check,
  minDaysToExpiry,
  onDone,
}: {
  receipt: GoodsReceiptDto;
  line: GoodsReceiptLineDto;
  check: LabelCheckDto | undefined;
  minDaysToExpiry: number;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<LabelForm>(() => labelFormOf(line, check));
  const [mrpError, setMrpError] = useState<string | null>(null);
  const [today] = useState(businessToday);
  const product = useProductFacts(line.variant.id);
  const body = labelBody(form);
  const live = product
    ? labelIssues({
        label: {
          mrpPaisa: body.mrpPaisa ?? null,
          mfgDate: body.mfgDate ?? null,
          expiryDate: body.expiryDate ?? null,
          bstiNo: body.bstiNo ?? null,
          bfsaNo: body.bfsaNo ?? null,
        },
        product,
        today,
        minDaysToExpiry,
      })
    : null;
  const save = useMutation({
    mutationFn: () =>
      api.put<LabelCheckDto[]>(`/goods-receipts/${receipt.id}/items/${line.id}/label-check`, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(checksKey(receipt.id), saved);
      // The label's MRP and expiry go onto the line.
      void queryClient.invalidateQueries({
        queryKey: purchasingKeys.document("receipts", receipt.id),
      });
      const mine = saved.find((entry) => entry.goodsReceiptItemId === line.id);
      if (mine && !mine.compliant)
        toast.warning(
          `Line ${line.lineNo}: ${mine.issues.length} label problem${mine.issues.length === 1 ? "" : "s"}`,
        );
      else toast.success(`Label of line ${line.lineNo} is OK`);
      onDone();
    },
  });
  const set = (patch: Partial<LabelForm>) => setForm((current) => ({ ...current, ...patch }));
  const prefix = `label-${line.id}`;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (mrpError) return;
        save.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Label of line {line.lineNo}</DialogTitle>
        <DialogDescription>
          {itemName(line.variant)} · write what is printed on the pack; leave a field empty when it
          is not printed.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id={`${prefix}-mrp`}
          label="MRP"
          hint={
            product?.mrpPaisa != null ? (
              <>
                Product MRP <Money value={paisa(product.mrpPaisa)} />
              </>
            ) : undefined
          }
          error={mrpError ?? undefined}
        >
          <MoneyInput
            id={`${prefix}-mrp`}
            value={form.mrpPaisa}
            onChange={(value) => {
              setMrpError(null);
              set({ mrpPaisa: value });
            }}
            onInputError={setMrpError}
          />
        </Field>
        <div className="hidden sm:block" />
        <Field id={`${prefix}-mfg`} label="Manufactured on">
          <Input
            id={`${prefix}-mfg`}
            type="date"
            value={form.mfgDate}
            onChange={(event) => set({ mfgDate: event.target.value })}
          />
        </Field>
        <Field id={`${prefix}-expiry`} label="Expires on" required={line.variant.trackExpiry}>
          <Input
            id={`${prefix}-expiry`}
            type="date"
            value={form.expiryDate}
            onChange={(event) => set({ expiryDate: event.target.value })}
          />
        </Field>
        <Field
          id={`${prefix}-bsti`}
          label="BSTI licence no."
          hint={product?.bstiLicenceNo ? `Product: ${product.bstiLicenceNo}` : undefined}
        >
          <Input
            id={`${prefix}-bsti`}
            value={form.bstiNo}
            maxLength={60}
            className="font-mono"
            onChange={(event) => set({ bstiNo: event.target.value })}
          />
        </Field>
        <Field
          id={`${prefix}-bfsa`}
          label="BFSA registration no."
          hint={product?.bfsaNo ? `Product: ${product.bfsaNo}` : undefined}
        >
          <Input
            id={`${prefix}-bfsa`}
            value={form.bfsaNo}
            maxLength={60}
            className="font-mono"
            onChange={(event) => set({ bfsaNo: event.target.value })}
          />
        </Field>
      </div>
      <Field id={`${prefix}-note`} label="Note" hint="Optional">
        <Textarea
          id={`${prefix}-note`}
          rows={2}
          maxLength={300}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </Field>
      {live === null ? null : live.length === 0 ? (
        <p role="status" className="flex items-center gap-2 text-sm text-success-strong">
          <CircleCheck aria-hidden className="size-4" />
          The label matches the product.
        </p>
      ) : (
        <div
          role="status"
          className="rounded-md border border-warning/50 bg-warning-soft p-3 text-sm"
        >
          <p className="font-medium">
            {live.length} problem{live.length === 1 ? "" : "s"} with this label
          </p>
          <ul className="mt-1 list-disc pl-5">
            {live.map((issue) => (
              <li key={issue}>{issueText(issue)}</li>
            ))}
          </ul>
        </div>
      )}
      <FormError message={save.isError ? errorMessage(save.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : "Save label check"}
        </Button>
      </DialogFooter>
    </form>
  );
}
