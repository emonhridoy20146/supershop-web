"use client";

import {
  addMonths,
  businessDateOf,
  paisa,
  TIER_CHANGE_REASON_LABELS,
  uuidv7,
  type CustomerTierDto,
  type TierDto,
} from "@supershop/shared";
import { Crown, Pencil, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { useCustomerMutation, useCustomerTier, useTiers } from "./api";
import {
  emptyTierForm,
  MAX_TIER_RANK,
  MULTIPLIER_OPTIONS,
  multiplierText,
  progressBp,
  tierBody,
  tierFormOf,
  tierProblems,
  type TierForm,
} from "./tier-model";

/** A manual tier holds a year unless staff choose otherwise. */
const MANUAL_TIER_MONTHS = 12;
const BP_PER_PERCENT = 100;
const RANK_OPTIONS = Array.from({ length: MAX_TIER_RANK }, (_, index) => ({
  value: String(index + 1),
  label: `Rank ${index + 1}`,
}));
/** API field paths that differ from the form's. */
const FORM_FIELD: Readonly<Record<string, string>> = { minSpendPaisa: "minSpend" };

const today = () => businessDateOf(new Date());

function TierDialog({
  tier,
  tiers,
  onClose,
}: {
  tier: TierDto | null;
  tiers: readonly TierDto[];
  onClose: () => void;
}) {
  const mutation = useCustomerMutation();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<TierForm>(() =>
    tier ? tierFormOf(tier) : emptyTierForm(tiers),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<TierForm>) => setForm((current) => ({ ...current, ...patch }));
  const submit = () => {
    const problems = tierProblems(form, id);
    if (Object.keys(problems).length > 0) return setErrors(problems);
    mutation.mutate(
      tier
        ? { method: "patch", path: `/tiers/${tier.id}`, body: tierBody(form) }
        : { method: "post", path: "/tiers", body: { id, ...tierBody(form) } },
      {
        onSuccess: () => {
          toast.success(tier ? `${form.name.trim()} saved` : `${form.name.trim()} added`);
          onClose();
        },
        onError: (failure) => {
          const fields = Object.fromEntries(
            Object.entries(fieldErrorsOf(failure)).map(([path, message]) => [
              FORM_FIELD[path] ?? path,
              message,
            ]),
          );
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{tier ? `Edit ${tier.name}` : "New tier"}</DialogTitle>
            <DialogDescription>
              Customers move up as soon as their spend reaches a tier, and down only when their tier
              runs out.
            </DialogDescription>
          </DialogHeader>
          <Field id="tier-name" label="Name" required error={error("name")}>
            <Input
              id="tier-name"
              value={form.name}
              maxLength={40}
              onChange={(event) => set({ name: event.target.value })}
              aria-invalid={Boolean(error("name")) || undefined}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="tier-rank"
              label="Rank"
              required
              hint="1 is the entry tier; higher is better."
              error={error("rank")}
            >
              <SelectControl
                id="tier-rank"
                value={form.rank}
                onChange={(rank) => set({ rank })}
                options={RANK_OPTIONS}
                placeholder="Choose"
                invalid={Boolean(error("rank"))}
              />
            </Field>
            <Field id="tier-multiplier" label="Points earned" error={error("earnMultiplierBp")}>
              <SelectControl
                id="tier-multiplier"
                value={form.earnMultiplierBp}
                onChange={(earnMultiplierBp) => set({ earnMultiplierBp })}
                options={MULTIPLIER_OPTIONS}
                placeholder="Choose"
              />
            </Field>
          </div>
          <Field
            id="tier-spend"
            label="Spend that earns it"
            required
            hint="Over the qualifying window set in operating rules."
            error={error("minSpend")}
          >
            <MoneyInput
              id="tier-spend"
              value={form.minSpend}
              onChange={(minSpend) => set({ minSpend })}
              aria-invalid={Boolean(error("minSpend")) || undefined}
            />
          </Field>
          <Field
            id="tier-benefits"
            label="Benefits"
            hint="Shown to staff and customers; tier prices are promotions limited to the tier."
            error={error("benefits")}
          >
            <Textarea
              id="tier-benefits"
              value={form.benefits}
              maxLength={1000}
              rows={3}
              onChange={(event) => set({ benefits: event.target.value })}
            />
          </Field>
          <SwitchRow
            id="tier-active"
            label="Active"
            description="Closing a tier moves its members to the tier their spend earns."
            checked={form.isActive}
            onCheckedChange={(isActive) => set({ isActive })}
          />
          <FormError message={errors.form ?? null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {tier ? "Save" : "Add tier"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** MKT-01: the tier ladder, lowest first, with members and what each tier gives. */
export function TiersScreen() {
  const { can } = useSession();
  const [show, setShow] = useState<"active" | "all">("active");
  const tiers = useTiers(show);
  const [editing, setEditing] = useState<TierDto | "new" | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const evaluate = useCustomerMutation();
  const canManage = can("tier.manage");
  return (
    <>
      <PageHeader
        title="Membership tiers"
        description="Tiers by spend: each earns more points and can have its own prices. Members are checked every night."
        primaryAction={
          canManage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              New tier
            </Button>
          ) : undefined
        }
        actions={
          canManage
            ? [
                {
                  label: "Check every customer now",
                  icon: RefreshCw,
                  onSelect: () => setEvaluating(true),
                },
              ]
            : []
        }
      />
      <div className="mb-4 w-full sm:w-56">
        <SelectControl
          id="tiers-show"
          ariaLabel="Show"
          value={show}
          onChange={(value) => setShow(value === "all" ? "all" : "active")}
          options={[
            { value: "active", label: "Active tiers" },
            { value: "all", label: "Active and closed" },
          ]}
          placeholder="Show"
        />
      </div>
      {tiers.isPending ? (
        <PageSkeleton rows={4} />
      ) : tiers.isError ? (
        <ErrorState error={tiers.error} onRetry={() => void tiers.refetch()} />
      ) : tiers.data.length === 0 ? (
        <EmptyState
          icon={Crown}
          title="No tiers yet"
          description="Add tiers such as Silver and Gold to reward customers who spend more."
          action={
            canManage ? (
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden />
                New tier
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ol className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Tiers">
          {tiers.data.map((tier) => (
            <li key={tier.id}>
              <Card className="h-full">
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      <Crown className="size-4 text-primary" aria-hidden />
                      {tier.name}
                      {tier.isActive ? null : <Badge tone="neutral">Closed</Badge>}
                    </CardTitle>
                    <CardDescription>
                      Rank {tier.rank} · from <Money value={paisa(tier.minSpendPaisa)} />
                    </CardDescription>
                  </div>
                  {canManage ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${tier.name}`}
                      onClick={() => setEditing(tier)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="flex flex-col gap-2 text-sm">
                  <dl className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col">
                      <dt className="text-muted-foreground">Points</dt>
                      <dd className="font-medium">{multiplierText(tier.earnMultiplierBp)}</dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="text-muted-foreground">Members</dt>
                      <dd className="font-medium tabular-nums">
                        {tier.members.toLocaleString("en-US")}
                      </dd>
                    </div>
                  </dl>
                  {tier.benefits ? (
                    <p className="whitespace-pre-line break-words">{tier.benefits}</p>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      )}
      {editing ? (
        <TierDialog
          tier={editing === "new" ? null : editing}
          tiers={tiers.data ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={evaluating}
        onOpenChange={setEvaluating}
        title="Check every customer now?"
        description="Runs tonight's tier check at once: customers who reached a tier move up, and those whose tier ran out move down."
        confirmLabel="Check now"
        pending={evaluate.isPending}
        onConfirm={() =>
          evaluate.mutate(
            { method: "post", path: "/tiers/evaluate", body: {} },
            {
              onSuccess: (result) => {
                const { evaluated, changed } = result as { evaluated: number; changed: number };
                toast.success(`${evaluated} customers checked, ${changed} changed tier`);
                setEvaluating(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function SetTierDialog({
  customerId,
  current,
  onClose,
}: {
  customerId: string;
  current: CustomerTierDto;
  onClose: () => void;
}) {
  const tiers = useTiers("active");
  const mutation = useCustomerMutation();
  const [tierId, setTierId] = useState(current.tier?.id ?? "");
  const [validUntil, setValidUntil] = useState(addMonths(today(), MANUAL_TIER_MONTHS));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = () => {
    const problems: Record<string, string> = {
      ...(reason.trim() ? {} : { reason: "Say why" }),
      ...(validUntil && validUntil >= today() ? {} : { validUntil: "Choose today or later" }),
    };
    if (Object.keys(problems).length > 0) return setErrors(problems);
    mutation.mutate(
      {
        method: "put",
        path: `/tiers/customers/${customerId}`,
        body: { tierId: tierId || null, validUntil, reason: reason.trim() },
      },
      {
        onSuccess: () => {
          toast.success("Tier set");
          onClose();
        },
        onError: (failure) => {
          const fields = fieldErrorsOf(failure);
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Set the tier</DialogTitle>
            <DialogDescription>
              Kept until the date you choose; after that the nightly check decides by spend again.
            </DialogDescription>
          </DialogHeader>
          <Field id="set-tier" label="Tier" error={error("tierId")}>
            <SelectControl
              id="set-tier"
              value={tierId}
              onChange={setTierId}
              noneLabel="No tier"
              options={(tiers.data ?? []).map((tier) => ({ value: tier.id, label: tier.name }))}
              placeholder={tiers.isPending ? "Loading tiers…" : "Choose"}
            />
          </Field>
          <Field id="set-tier-until" label="Keep until" required error={error("validUntil")}>
            <Input
              id="set-tier-until"
              type="date"
              min={today()}
              value={validUntil}
              onChange={(event) => setValidUntil(event.target.value)}
              aria-invalid={Boolean(error("validUntil")) || undefined}
            />
          </Field>
          <Field id="set-tier-reason" label="Reason" required error={error("reason")}>
            <Textarea
              id="set-tier-reason"
              value={reason}
              maxLength={300}
              rows={2}
              onChange={(event) => setReason(event.target.value)}
              aria-invalid={Boolean(error("reason")) || undefined}
            />
          </Field>
          <FormError message={errors.form ?? null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Set tier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The customer 360 "Tier" tab: the tier held, progress to the next one and every change. */
export function CustomerTier({ customerId }: { customerId: string }) {
  const { can } = useSession();
  const tier = useCustomerTier(customerId);
  const [setting, setSetting] = useState(false);
  if (tier.isPending) return <PageSkeleton rows={3} />;
  if (tier.isError) return <ErrorState error={tier.error} onRetry={() => void tier.refetch()} />;
  const data = tier.data;
  const progress = data.next
    ? progressBp(data.qualifyingSpendPaisa, data.next.spendNeededPaisa)
    : null;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="flex items-center gap-2">
              <Crown className="size-4 text-primary" aria-hidden />
              {data.tier ? data.tier.name : "No tier"}
            </CardTitle>
            <CardDescription>
              {data.tier
                ? `Since ${data.since ? formatDate(data.since) : "—"}${data.validUntil ? `, until ${formatDate(data.validUntil)}` : ""}.`
                : "Their spend has not reached a tier yet."}{" "}
              Qualifying spend: <Money value={paisa(data.qualifyingSpendPaisa)} />.
            </CardDescription>
          </div>
          {can("tier.manage") ? (
            <Button variant="outline" onClick={() => setSetting(true)}>
              <Pencil aria-hidden />
              Set tier
            </Button>
          ) : null}
        </CardHeader>
        {data.next && progress !== null ? (
          <CardContent className="flex flex-col gap-2">
            <span className="text-sm">
              <Money value={paisa(data.next.spendNeededPaisa)} /> more to reach{" "}
              <span className="font-medium">{data.next.name}</span>
            </span>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="meter"
              aria-label={`Progress to ${data.next.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress / BP_PER_PERCENT)}
              aria-valuetext={`${formatPercent(progress)} of the way to ${data.next.name}`}
            >
              <div
                className="h-full bg-primary"
                // A width that follows the data cannot be a utility class.
                style={{ width: `${progress / BP_PER_PERCENT}%` }}
              />
            </div>
          </CardContent>
        ) : null}
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="tier-history">
        <h2 id="tier-history" className="text-base font-semibold">
          Tier changes
        </h2>
        {data.history.length === 0 ? (
          <EmptyState
            icon={Crown}
            title="No changes yet"
            description="Upgrades, renewals, downgrades and tiers set by staff appear here."
          />
        ) : (
          <ol className="flex flex-col gap-2">
            {data.history.map((change) => (
              <li
                key={`${change.at}-${change.to?.id ?? "none"}`}
                className="flex flex-col gap-1 rounded-lg border p-3"
              >
                <span className="font-medium">
                  {change.from?.name ?? "No tier"} → {change.to?.name ?? "No tier"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {TIER_CHANGE_REASON_LABELS[change.reason]} · {formatDateTime(change.at)} · spend{" "}
                  <Money value={paisa(change.spendPaisa)} />
                </span>
                {change.note ? <span className="text-sm">{change.note}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
      {setting ? (
        <SetTierDialog customerId={customerId} current={data} onClose={() => setSetting(false)} />
      ) : null}
    </div>
  );
}
