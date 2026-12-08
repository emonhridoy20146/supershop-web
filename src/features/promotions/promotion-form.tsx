"use client";

import {
  createPromotionBodySchema,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PROMOTION_TYPE_LABELS,
  PROMOTION_TYPES,
  uuidv7,
  type BrandDto,
  PROMOTION_FUNDING_SOURCES,
  type PromotionFunderDto,
  type PaymentMethod,
  type PromotionDto,
  type PromotionFundingSource,
  type PromotionType,
  type SaleChannel,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAllCustomerGroups, useTiers } from "@/features/customers/api";
import { errorMessage, isStale, useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { ApiError, api } from "@/lib/api";
import {
  blankTier,
  bodyOf,
  emptyForm,
  formOf,
  newKey,
  type BillRewardKind,
  type MixRewardKind,
  type PromotionForm,
  FUNDING_SOURCE_LABELS,
} from "./promotion-model";
import { PROMOTION_FUNDERS } from "@/features/promotion-funders/funder-model";
import { TargetList, TargetPicker, withTarget } from "./target-picker";

const TYPE_HELP: Readonly<Record<PromotionType, string>> = {
  percent: "A percentage off every unit of the chosen items.",
  amount: "Taka off every unit (each piece, kg or litre).",
  fixed_price: "The chosen items sell at this price while the promotion runs.",
  buy_x_get_y: "Buy a number of the items, get more of them (or other items) free or cheaper.",
  multi_buy: "A set number of the items for a set price, e.g. 3 for ৳100.",
  mix_and_match: "Any mix of the items in a set earns a reward, e.g. any 3 biscuits for ৳100.",
  bundle_price: "Named items bought together sell for one price, e.g. tea + sugar + biscuits.",
  bill_discount: "Money off, or a free gift, once the bill reaches an amount.",
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Check({
  id,
  label,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        disabled={disabled}
      />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20 },
    })
  ).data.map((supplier) => ({ id: supplier.id, name: supplier.name }));
const searchBrands = async (q: string) =>
  (await api.list<BrandDto>("/brands", { query: { q, status: "active", pageSize: 20 } })).data.map(
    (brand) => ({
      id: brand.id,
      name: brand.name,
    }),
  );

const searchFunders = (kind: "bank" | "mfs") => async (q: string) =>
  (
    await api.list<PromotionFunderDto>("/promotion-funders", {
      query: { q, kind, active: "true", pageSize: 20 },
    })
  ).data.map((funder) => ({ id: funder.id, name: funder.name }));

/** Where the funder of a source is looked up. */
function funderSearch(source: PromotionFundingSource) {
  if (source === "supplier") return searchSuppliers;
  if (source === "brand") return searchBrands;
  return searchFunders(source === "bank" ? "bank" : "mfs");
}

const FUNDER_LABEL: Readonly<Record<PromotionFundingSource, string>> = {
  shop: "Funder",
  supplier: "Supplier",
  brand: "Brand",
  bank: "Bank",
  mfs: "Mobile wallet",
};

/** Field paths of the request (`config.percentBp`) as the form's error keys. */
function issueKey(path: readonly PropertyKey[]): string {
  return path.map(String).join(".");
}

/** Schema messages for empty or unreadable fields, in words a shop manager uses. */
export function friendlyIssue(key: string, message: string): string {
  const generic = /^(Required|Invalid input|Expected|Rate must|Too small|Number must)/i.test(
    message,
  );
  if (!generic) return message;
  if (key === "name") return "Enter a name";
  if (/percentBp$|shareBp$/.test(key)) return "Write a percentage, e.g. 10 or 12.5";
  if (/Paisa$/.test(key)) return "Enter the amount";
  if (/QtyMilli$/.test(key)) return "Enter the quantity";
  if (/variantId$|target$/.test(key)) return "Choose the item";
  if (key === "startsAt") return "Choose when it starts";
  if (key === "funding.funderId") return "Choose who pays";
  return message;
}

export function PromotionEditor({
  promotion,
  funderName = "",
}: {
  promotion?: PromotionDto;
  /** The funder's name, for a promotion paid for by a supplier or brand. */
  funderName?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const branches = useAllBranches("active");
  const groups = useAllCustomerGroups("active");
  const tiers = useTiers("active");
  const current = promotion ?? null;
  const started = current !== null && current.status !== "scheduled";
  const [id] = useState(() => current?.id ?? uuidv7());
  const [form, setForm] = useState<PromotionForm>(() => {
    if (!current) return emptyForm(new Date());
    const loaded = formOf(current, new Date());
    return loaded.funder ? { ...loaded, funder: { ...loaded.funder, name: funderName } } : loaded;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<PromotionForm>) => {
    setTouched(true);
    setForm((all) => ({ ...all, ...patch }));
  };
  const err = (key: string) => errors[key] || undefined;
  const type = form.type;
  const usesTargets = type !== "bundle_price" && type !== "bill_discount";
  const withLimit =
    type === "buy_x_get_y" ||
    type === "multi_buy" ||
    type === "mix_and_match" ||
    type === "bundle_price";

  const submit = async () => {
    const body = bodyOf(form);
    const checked = createPromotionBodySchema.safeParse({ id, ...body });
    if (!checked.success) {
      const map: Record<string, string> = {};
      for (const issue of checked.error.issues) {
        const key = issueKey(issue.path);
        map[key] ??= friendlyIssue(key, issue.message);
      }
      setErrors(map);
      setProblems([...new Set(Object.values(map))].slice(0, 6));
      setFormError("Check the highlighted fields");
      return;
    }
    setErrors({});
    setProblems([]);
    setFormError(null);
    setPending(true);
    try {
      if (current) {
        const { startsAt, config, ...rest } = body;
        // A started promotion keeps its start and type; send them only while it is scheduled.
        await api.patch(`/promotions/${current.id}`, {
          ...rest,
          ...(started ? {} : { startsAt }),
          config,
          ifUnmodifiedSince: current.updatedAt,
        });
      } else {
        await api.post("/promotions", { id, ...body });
      }
      await queryClient.invalidateQueries({ queryKey: ["promotions"] });
      setSaved(true);
      toast.success(current ? "Promotion saved" : `${form.name.trim()} created`);
      router.push(`/promotions/${id}`);
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors.length > 0)
        setErrors(
          Object.fromEntries(error.fieldErrors.map((issue) => [issue.path, issue.message])),
        );
      setFormError(
        isStale(error)
          ? "Someone else changed this promotion. Reload the page and try again."
          : errorMessage(error),
      );
    } finally {
      setPending(false);
    }
  };

  const typeFields: ReactNode = (() => {
    switch (type) {
      case "percent":
        return (
          <Field id="pr-percent" label="Percentage off" required error={err("config.percentBp")}>
            <Input
              id="pr-percent"
              inputMode="decimal"
              value={form.percent}
              onChange={(event) => set({ percent: event.target.value })}
              className="w-28 text-right tabular-nums"
              placeholder="10"
            />
          </Field>
        );
      case "amount":
        return (
          <Field
            id="pr-amount"
            label="Taka off each unit"
            required
            error={err("config.amountPaisa")}
          >
            <MoneyInput id="pr-amount" value={form.amount} onChange={(amount) => set({ amount })} />
          </Field>
        );
      case "fixed_price":
        return (
          <Field
            id="pr-fixed"
            label="Special price per unit"
            required
            error={err("config.pricePaisa")}
          >
            <MoneyInput
              id="pr-fixed"
              value={form.fixedPrice}
              onChange={(fixedPrice) => set({ fixedPrice })}
            />
          </Field>
        );
      case "buy_x_get_y":
        return (
          <>
            <Field id="pr-buy" label="Buy" required error={err("config.buyQtyMilli")}>
              <QtyInput
                id="pr-buy"
                value={form.buyQty}
                onChange={(buyQty) => set({ buyQty })}
                allowsFraction
                unit="units"
              />
            </Field>
            <Field id="pr-get" label="Get" required error={err("config.getQtyMilli")}>
              <QtyInput
                id="pr-get"
                value={form.getQty}
                onChange={(getQty) => set({ getQty })}
                allowsFraction
                unit="units"
              />
            </Field>
            <Field
              id="pr-reward-percent"
              label="Off the reward (%)"
              hint="100 = free"
              error={err("config.rewardPercentBp")}
            >
              <Input
                id="pr-reward-percent"
                inputMode="decimal"
                value={form.rewardPercent}
                onChange={(event) => set({ rewardPercent: event.target.value })}
                className="w-28 text-right tabular-nums"
              />
            </Field>
            <div className="flex flex-col gap-2 md:col-span-2">
              <span className="text-sm font-medium">Reward items</span>
              <p className="text-xs text-muted-foreground">
                Empty = the same items as the promotion.
              </p>
              <TargetPicker
                id="pr-reward-targets"
                onPick={(target) => set({ rewardTargets: withTarget(form.rewardTargets, target) })}
              />
              <TargetList
                label="Reward items"
                targets={form.rewardTargets}
                onChange={(rewardTargets) => set({ rewardTargets })}
              />
            </div>
            <div className="flex flex-col gap-2 md:col-span-2">
              <span className="text-sm font-medium">Add the reward automatically</span>
              <p className="text-xs text-muted-foreground">
                Optional: when the customer qualifies but has not brought the reward, this SKU is
                added to the bill.
              </p>
              {form.autoAddReward ? (
                <TargetList
                  label="Auto-added reward"
                  targets={[form.autoAddReward]}
                  onChange={() => set({ autoAddReward: null })}
                />
              ) : (
                <TargetPicker
                  id="pr-auto-reward"
                  variantsOnly
                  onPick={(autoAddReward) => set({ autoAddReward })}
                />
              )}
            </div>
          </>
        );
      case "multi_buy":
        return (
          <>
            <Field id="pr-multi-qty" label="Quantity" required error={err("config.qtyMilli")}>
              <QtyInput
                id="pr-multi-qty"
                value={form.multiQty}
                onChange={(multiQty) => set({ multiQty })}
                allowsFraction
                unit="units"
              />
            </Field>
            <Field id="pr-multi-price" label="For" required error={err("config.pricePaisa")}>
              <MoneyInput
                id="pr-multi-price"
                value={form.multiPrice}
                onChange={(multiPrice) => set({ multiPrice })}
              />
            </Field>
          </>
        );
      case "mix_and_match":
        return (
          <>
            <Field id="pr-mix-qty" label="Any quantity of" required error={err("config.qtyMilli")}>
              <QtyInput
                id="pr-mix-qty"
                value={form.mixQty}
                onChange={(mixQty) => set({ mixQty })}
                allowsFraction
                unit="units"
              />
            </Field>
            <Field id="pr-mix-kind" label="Reward">
              <SelectControl
                id="pr-mix-kind"
                value={form.mixKind}
                onChange={(value) => set({ mixKind: value as MixRewardKind })}
                placeholder="Reward"
                options={[
                  { value: "set_price", label: "The set for a price" },
                  { value: "percent", label: "A percentage off the set" },
                  { value: "cheapest_free", label: "The cheapest ones free" },
                ]}
              />
            </Field>
            {form.mixKind === "set_price" ? (
              <Field
                id="pr-mix-price"
                label="Set price"
                required
                error={err("config.reward.pricePaisa")}
              >
                <MoneyInput
                  id="pr-mix-price"
                  value={form.mixPrice}
                  onChange={(mixPrice) => set({ mixPrice })}
                />
              </Field>
            ) : form.mixKind === "percent" ? (
              <Field
                id="pr-mix-percent"
                label="Percentage off"
                required
                error={err("config.reward.percentBp")}
              >
                <Input
                  id="pr-mix-percent"
                  inputMode="decimal"
                  value={form.mixPercent}
                  onChange={(event) => set({ mixPercent: event.target.value })}
                  className="w-28 text-right tabular-nums"
                />
              </Field>
            ) : (
              <Field
                id="pr-mix-free"
                label="Free units per set"
                required
                error={err("config.reward.freeQtyMilli")}
              >
                <QtyInput
                  id="pr-mix-free"
                  value={form.mixFreeQty}
                  onChange={(mixFreeQty) => set({ mixFreeQty })}
                  allowsFraction
                  unit="units"
                />
              </Field>
            )}
          </>
        );
      case "bundle_price":
        return (
          <>
            <div className="flex flex-col gap-2 md:col-span-2">
              <span className="text-sm font-medium">Items in the bundle</span>
              {err("config.components") ? (
                <p role="alert" className="text-xs font-medium text-destructive-strong">
                  {err("config.components")}
                </p>
              ) : null}
              <ul className="flex flex-col divide-y rounded-md border">
                {form.components.map((component, index) => (
                  <li key={component.key} className="flex flex-wrap items-start gap-2 p-2">
                    <div className="min-w-0 flex-1 basis-60">
                      {component.target ? (
                        <TargetList
                          label={`Bundle item ${index + 1}`}
                          targets={[component.target]}
                          onChange={() =>
                            set({
                              components: form.components.map((entry) =>
                                entry.key === component.key ? { ...entry, target: null } : entry,
                              ),
                            })
                          }
                        />
                      ) : (
                        <TargetPicker
                          id={`pr-component-${component.key}`}
                          onPick={(target) =>
                            set({
                              components: form.components.map((entry) =>
                                entry.key === component.key ? { ...entry, target } : entry,
                              ),
                            })
                          }
                        />
                      )}
                      {err(`config.components.${index}.target`) ? (
                        <span role="alert" className="text-xs font-medium text-destructive-strong">
                          Choose the item
                        </span>
                      ) : null}
                    </div>
                    <div className="w-28">
                      <QtyInput
                        aria-label={`Quantity of bundle item ${index + 1}`}
                        unit="units"
                        value={component.qty}
                        onChange={(qty) =>
                          set({
                            components: form.components.map((entry) =>
                              entry.key === component.key ? { ...entry, qty } : entry,
                            ),
                          })
                        }
                        allowsFraction
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove bundle item ${index + 1}`}
                      disabled={form.components.length <= 2}
                      onClick={() =>
                        set({
                          components: form.components.filter(
                            (entry) => entry.key !== component.key,
                          ),
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
              {form.components.length < 10 ? (
                <Button
                  variant="outline"
                  className="self-start"
                  onClick={() =>
                    set({
                      components: [
                        ...form.components,
                        { key: newKey("component"), target: null, qty: null },
                      ],
                    })
                  }
                >
                  <Plus aria-hidden />
                  Add item
                </Button>
              ) : null}
            </div>
            <Field
              id="pr-bundle-price"
              label="Bundle price"
              required
              error={err("config.pricePaisa")}
            >
              <MoneyInput
                id="pr-bundle-price"
                value={form.bundlePrice}
                onChange={(bundlePrice) => set({ bundlePrice })}
              />
            </Field>
          </>
        );
      case "bill_discount":
        return (
          <div className="flex flex-col gap-3 md:col-span-2">
            <span className="text-sm font-medium">
              Tiers (the highest one the bill reaches applies)
            </span>
            {err("config.tiers") ? (
              <p role="alert" className="text-xs font-medium text-destructive-strong">
                {err("config.tiers")}
              </p>
            ) : null}
            <ul className="flex flex-col divide-y rounded-md border">
              {form.tiers.map((tier, index) => {
                const update = (patch: Partial<typeof tier>) =>
                  set({
                    tiers: form.tiers.map((entry) =>
                      entry.key === tier.key ? { ...entry, ...patch } : entry,
                    ),
                  });
                return (
                  <li key={tier.key} className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Field
                      id={`pr-tier-min-${tier.key}`}
                      label="Bill from"
                      error={err(`config.tiers.${index}.minBillPaisa`)}
                    >
                      <MoneyInput
                        id={`pr-tier-min-${tier.key}`}
                        value={tier.minBill}
                        onChange={(minBill) => update({ minBill })}
                      />
                    </Field>
                    <Field id={`pr-tier-kind-${tier.key}`} label="Reward">
                      <SelectControl
                        id={`pr-tier-kind-${tier.key}`}
                        value={tier.kind}
                        onChange={(value) => update({ kind: value as BillRewardKind })}
                        placeholder="Reward"
                        options={[
                          { value: "percent", label: "Percentage off" },
                          { value: "amount", label: "Taka off" },
                          { value: "free_item", label: "A free gift" },
                        ]}
                      />
                    </Field>
                    {tier.kind === "percent" ? (
                      <>
                        <Field
                          id={`pr-tier-percent-${tier.key}`}
                          label="Percentage"
                          error={err(`config.tiers.${index}.reward.percentBp`)}
                        >
                          <Input
                            id={`pr-tier-percent-${tier.key}`}
                            inputMode="decimal"
                            value={tier.percent}
                            onChange={(event) => update({ percent: event.target.value })}
                            className="text-right tabular-nums"
                          />
                        </Field>
                        <Field id={`pr-tier-cap-${tier.key}`} label="At most" hint="Optional cap">
                          <MoneyInput
                            id={`pr-tier-cap-${tier.key}`}
                            value={tier.maxDiscount}
                            onChange={(maxDiscount) => update({ maxDiscount })}
                          />
                        </Field>
                      </>
                    ) : tier.kind === "amount" ? (
                      <Field
                        id={`pr-tier-amount-${tier.key}`}
                        label="Taka off"
                        error={err(`config.tiers.${index}.reward.amountPaisa`)}
                      >
                        <MoneyInput
                          id={`pr-tier-amount-${tier.key}`}
                          value={tier.amount}
                          onChange={(amount) => update({ amount })}
                        />
                      </Field>
                    ) : (
                      <>
                        <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-1">
                          <span className="text-sm font-medium">Gift</span>
                          {tier.freeItem ? (
                            <TargetList
                              label="Gift"
                              targets={[tier.freeItem]}
                              onChange={() => update({ freeItem: null })}
                            />
                          ) : (
                            <TargetPicker
                              id={`pr-tier-gift-${tier.key}`}
                              variantsOnly
                              onPick={(freeItem) => update({ freeItem })}
                            />
                          )}
                          {err(`config.tiers.${index}.reward.variantId`) ? (
                            <span
                              role="alert"
                              className="text-xs font-medium text-destructive-strong"
                            >
                              Choose the gift
                            </span>
                          ) : null}
                        </div>
                        <Field id={`pr-tier-gift-qty-${tier.key}`} label="Quantity">
                          <QtyInput
                            id={`pr-tier-gift-qty-${tier.key}`}
                            value={tier.freeQty}
                            onChange={(freeQty) => update({ freeQty })}
                            allowsFraction
                            unit="units"
                          />
                        </Field>
                      </>
                    )}
                    {form.tiers.length > 1 ? (
                      <Button
                        variant="ghost"
                        className="self-end justify-self-start"
                        onClick={() =>
                          set({ tiers: form.tiers.filter((entry) => entry.key !== tier.key) })
                        }
                      >
                        <Trash2 aria-hidden />
                        Remove tier
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {form.tiers.length < 10 ? (
              <Button
                variant="outline"
                className="self-start"
                onClick={() => set({ tiers: [...form.tiers, blankTier()] })}
              >
                <Plus aria-hidden />
                Add tier
              </Button>
            ) : null}
            <Check
              id="pr-stackable"
              label="Stacks on top of another bill discount"
              checked={form.stackable}
              onChange={(stackable) => set({ stackable })}
            />
          </div>
        );
    }
  })();

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      dirty={touched && !saved}
      pending={pending}
      submitLabel={current ? "Save promotion" : "Create promotion"}
      onCancel={() => router.push(current ? `/promotions/${current.id}` : "/promotions")}
      error={
        <>
          <FormError message={formError} />
          {problems.length > 0 ? (
            <ul className="-mt-2 list-disc pl-6 text-sm text-destructive-strong">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : null}
        </>
      }
      stickyActions
    >
      {started ? (
        <Alert tone="info" title="This promotion has started">
          Its type and start stay as they are; what it gives, its items, limits and end can change.
          Sales already made keep their discounts.
        </Alert>
      ) : null}
      <FormSection title="Offer" description={TYPE_HELP[type]}>
        <Field id="pr-name" label="Name" required error={err("name")}>
          <Input
            id="pr-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={120}
            placeholder="e.g. Winter rice week"
          />
        </Field>
        <Field id="pr-type" label="Kind of offer" required>
          <SelectControl
            id="pr-type"
            value={type}
            onChange={(value) => set({ type: value as PromotionType })}
            placeholder="Kind"
            options={PROMOTION_TYPES.map((value) => ({
              value,
              label: PROMOTION_TYPE_LABELS[value],
            }))}
            disabled={started}
          />
        </Field>
        {typeFields}
        {withLimit ? (
          <Field
            id="pr-max-apps"
            label="At most per bill"
            hint="Times the offer applies on one bill; empty = no limit"
            error={err("config.maxApplications")}
          >
            <Input
              id="pr-max-apps"
              inputMode="numeric"
              value={form.maxApplications}
              onChange={(event) =>
                set({ maxApplications: event.target.value.replace(/\D/g, "").slice(0, 4) })
              }
              className="w-28 text-right tabular-nums"
            />
          </Field>
        ) : null}
        <Field
          id="pr-description"
          label="Description"
          hint="Shown to staff and online customers"
          className="md:col-span-2"
        >
          <Textarea
            id="pr-description"
            value={form.description}
            onChange={(event) => set({ description: event.target.value })}
            maxLength={500}
            rows={2}
          />
        </Field>
      </FormSection>

      <FormSection
        title="Items"
        description={
          usesTargets
            ? "What the offer applies to, and what it never touches."
            : "Items the offer never touches."
        }
      >
        {usesTargets ? (
          <div className="flex flex-col gap-3 md:col-span-2">
            <SwitchRow
              id="pr-all"
              label="Every item"
              description="All products, except the exclusions below."
              checked={form.appliesToAll}
              onCheckedChange={(appliesToAll) => set({ appliesToAll })}
            />
            {form.appliesToAll ? null : (
              <>
                <TargetPicker
                  id="pr-targets"
                  onPick={(target) => set({ targets: withTarget(form.targets, target) })}
                />
                {err("targets") ? (
                  <p role="alert" className="text-xs font-medium text-destructive-strong">
                    {err("targets")}
                  </p>
                ) : null}
                <TargetList
                  label="Items"
                  targets={form.targets}
                  onChange={(targets) => set({ targets })}
                />
              </>
            )}
          </div>
        ) : null}
        <div className="flex flex-col gap-2 md:col-span-2">
          <span className="text-sm font-medium">Exclusions</span>
          <TargetPicker
            id="pr-exclusions"
            onPick={(target) => set({ exclusions: withTarget(form.exclusions, target) })}
            placeholder="Search items to leave out"
          />
          <TargetList
            label="Exclusions"
            targets={form.exclusions}
            onChange={(exclusions) => set({ exclusions })}
          />
          <p className="text-xs text-muted-foreground">
            Infant formula is never discounted, whatever is chosen here.
          </p>
        </div>
      </FormSection>

      <FormSection
        title="When"
        description="Dhaka time. Leave the end empty to run until it is ended."
      >
        <Field id="pr-start" label="Starts" required error={err("startsAt")}>
          <Input
            id="pr-start"
            type="datetime-local"
            value={form.startsAt}
            onChange={(event) => set({ startsAt: event.target.value })}
            disabled={started}
          />
        </Field>
        <Field id="pr-end" label="Ends" error={err("endsAt")}>
          <Input
            id="pr-end"
            type="datetime-local"
            value={form.endsAt}
            onChange={(event) => set({ endsAt: event.target.value })}
          />
        </Field>
        <div className="flex flex-col gap-3 md:col-span-2">
          <SwitchRow
            id="pr-scheduled"
            label="Only on some days or hours"
            description="Happy hours and day-of-week offers."
            checked={form.scheduled}
            onCheckedChange={(scheduled) => set({ scheduled })}
          />
          {form.scheduled ? (
            <>
              <div className="flex flex-wrap gap-3" role="group" aria-label="Days">
                {DAYS.map((day, index) => (
                  <Check
                    key={day}
                    id={`pr-day-${index + 1}`}
                    label={day}
                    checked={form.days.includes(index + 1)}
                    onChange={(on) =>
                      set({
                        days: on
                          ? [...form.days, index + 1]
                          : form.days.filter((value) => value !== index + 1),
                      })
                    }
                  />
                ))}
              </div>
              {err("schedule.daysOfWeek") ? (
                <p role="alert" className="text-xs font-medium text-destructive-strong">
                  Choose at least one day
                </p>
              ) : null}
              <ul className="flex flex-col gap-2">
                {form.windows.map((window, index) => (
                  <li key={index} className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label={`Window ${index + 1} from`}
                      type="time"
                      value={window.from}
                      onChange={(event) =>
                        set({
                          windows: form.windows.map((entry, at) =>
                            at === index ? { ...entry, from: event.target.value } : entry,
                          ),
                        })
                      }
                      className="w-32"
                    />
                    <span className="text-sm text-muted-foreground">to</span>
                    <Input
                      aria-label={`Window ${index + 1} to`}
                      type="time"
                      value={window.to}
                      onChange={(event) =>
                        set({
                          windows: form.windows.map((entry, at) =>
                            at === index ? { ...entry, to: event.target.value } : entry,
                          ),
                        })
                      }
                      className="w-32"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove window ${index + 1}`}
                      onClick={() => set({ windows: form.windows.filter((_, at) => at !== index) })}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                    {err(`schedule.windows.${index}.to`) ? (
                      <span role="alert" className="text-xs font-medium text-destructive-strong">
                        {err(`schedule.windows.${index}.to`)}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              {form.windows.length < 6 ? (
                <Button
                  variant="outline"
                  className="self-start"
                  onClick={() =>
                    set({ windows: [...form.windows, { from: "17:00", to: "21:00" }] })
                  }
                >
                  <Plus aria-hidden />
                  Add hours
                </Button>
              ) : null}
              <p className="text-xs text-muted-foreground">
                No hours = all day on the chosen days. Hours past midnight run into the next day.
              </p>
            </>
          ) : null}
        </div>
      </FormSection>

      <FormSection
        title="Where and who"
        description="Leave branches and channels empty for all of them."
      >
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Branches</span>
          <div className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-md border p-3">
            {(branches.data ?? []).map((branch) => (
              <Check
                key={branch.id}
                id={`pr-branch-${branch.id}`}
                label={`${branch.code} · ${branch.name}`}
                checked={form.branchIds.includes(branch.id)}
                onChange={(on) =>
                  set({
                    branchIds: on
                      ? [...form.branchIds, branch.id]
                      : form.branchIds.filter((value) => value !== branch.id),
                  })
                }
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {form.branchIds.length === 0 ? "Every branch." : `${form.branchIds.length} branches.`}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium">Channels</span>
          {(["pos", "online"] as SaleChannel[]).map((channel) => (
            <Check
              key={channel}
              id={`pr-channel-${channel}`}
              label={channel === "pos" ? "Shop counter (POS)" : "Online shop"}
              checked={form.channels.includes(channel)}
              onChange={(on) =>
                set({
                  channels: on
                    ? [...form.channels, channel]
                    : form.channels.filter((value) => value !== channel),
                })
              }
            />
          ))}
          <SwitchRow
            id="pr-member"
            label="Members only"
            description="Only for a customer chosen at the till."
            checked={form.memberOnly || form.groupIds.length > 0 || form.tierIds.length > 0}
            onCheckedChange={(memberOnly) => set({ memberOnly })}
          />
          {err("eligibility.memberOnly") ? (
            <p role="alert" className="text-xs font-medium text-destructive-strong">
              {err("eligibility.memberOnly")}
            </p>
          ) : null}
        </div>
        {(groups.data ?? []).length > 0 ? (
          <div className="flex flex-col gap-2 md:col-span-2">
            <span className="text-sm font-medium">Customer groups</span>
            <div className="flex flex-wrap gap-4">
              {(groups.data ?? []).map((group) => (
                <Check
                  key={group.id}
                  id={`pr-group-${group.id}`}
                  label={group.name}
                  checked={form.groupIds.includes(group.id)}
                  onChange={(on) =>
                    set({
                      groupIds: on
                        ? [...form.groupIds, group.id]
                        : form.groupIds.filter((value) => value !== group.id),
                    })
                  }
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">None = every customer.</p>
          </div>
        ) : null}
        {(tiers.data ?? []).length > 0 ? (
          <div className="flex flex-col gap-2 md:col-span-2">
            <span className="text-sm font-medium">Membership tiers</span>
            <div className="flex flex-wrap gap-4">
              {(tiers.data ?? []).map((tier) => (
                <Check
                  key={tier.id}
                  id={`pr-tier-${tier.id}`}
                  label={tier.name}
                  checked={form.tierIds.includes(tier.id)}
                  onChange={(on) =>
                    set({
                      tierIds: on
                        ? [...form.tierIds, tier.id]
                        : form.tierIds.filter((value) => value !== tier.id),
                    })
                  }
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Tier pricing: only customers in a ticked tier get it. None = every tier.
            </p>
          </div>
        ) : null}
        <div className="md:col-span-2">
          <SwitchRow
            id="pr-coupon"
            label="Only with a coupon code"
            description="Add the codes on the promotion page after saving."
            checked={form.couponOnly}
            onCheckedChange={(couponOnly) => set({ couponOnly })}
          />
        </div>
      </FormSection>

      <FormSection
        title="Payment offer"
        description="Card, bKash or other wallet offers: the discount needs a payment of one of these kinds."
      >
        <div className="flex flex-col gap-3 md:col-span-2">
          <SwitchRow
            id="pr-tender"
            label="Needs a payment method"
            checked={form.tenderOn}
            onCheckedChange={(tenderOn) => set({ tenderOn })}
          />
          {form.tenderOn ? (
            <>
              <div className="flex flex-wrap gap-4" role="group" aria-label="Payment methods">
                {PAYMENT_METHODS.filter((method) => method !== "credit" && method !== "points").map(
                  (method) => (
                    <Check
                      key={method}
                      id={`pr-method-${method}`}
                      label={PAYMENT_METHOD_LABELS[method]}
                      checked={form.tenderMethods.includes(method)}
                      onChange={(on) =>
                        set({
                          tenderMethods: on
                            ? [...form.tenderMethods, method]
                            : form.tenderMethods.filter((value: PaymentMethod) => value !== method),
                        })
                      }
                    />
                  ),
                )}
              </div>
              {err("tender.methods") ? (
                <p role="alert" className="text-xs font-medium text-destructive-strong">
                  Choose at least one method
                </p>
              ) : null}
              <div className="grid gap-4 md:grid-cols-3">
                <Field
                  id="pr-bins"
                  label="Card BIN prefixes"
                  hint="First 4–8 digits, comma-separated; empty = any card"
                  error={err("tender.cardBinPrefixes")}
                >
                  <Input
                    id="pr-bins"
                    value={form.binPrefixes}
                    onChange={(event) => set({ binPrefixes: event.target.value })}
                    inputMode="numeric"
                  />
                </Field>
                <Field
                  id="pr-campaigns"
                  label="Wallet campaign codes"
                  hint="Comma-separated"
                  error={err("tender.campaignCodes")}
                >
                  <Input
                    id="pr-campaigns"
                    value={form.campaignCodes}
                    onChange={(event) => set({ campaignCodes: event.target.value })}
                    className="uppercase"
                  />
                </Field>
                <Field id="pr-min-tender" label="Payment of at least">
                  <MoneyInput
                    id="pr-min-tender"
                    value={form.minTender}
                    onChange={(minTender) => set({ minTender })}
                  />
                </Field>
              </div>
            </>
          ) : null}
        </div>
      </FormSection>

      <FormSection
        title="Limits and funding"
        description="Caps keep the cost of a promotion in check; all are optional."
      >
        <Field id="pr-max-bill" label="Most discount per bill">
          <MoneyInput
            id="pr-max-bill"
            value={form.maxPerBill}
            onChange={(maxPerBill) => set({ maxPerBill })}
          />
        </Field>
        <Field
          id="pr-budget"
          label="Campaign budget"
          hint="Stops when the total discount reaches it"
        >
          <MoneyInput id="pr-budget" value={form.budget} onChange={(budget) => set({ budget })} />
        </Field>
        <Field id="pr-customer-budget" label="Budget per customer" hint="Members only">
          <MoneyInput
            id="pr-customer-budget"
            value={form.perCustomerBudget}
            onChange={(perCustomerBudget) => set({ perCustomerBudget })}
          />
        </Field>
        <Field id="pr-uses" label="Uses in all">
          <Input
            id="pr-uses"
            inputMode="numeric"
            value={form.maxUses}
            onChange={(event) =>
              set({ maxUses: event.target.value.replace(/\D/g, "").slice(0, 9) })
            }
            className="text-right tabular-nums"
          />
        </Field>
        <Field id="pr-customer-uses" label="Uses per customer" hint="Members only">
          <Input
            id="pr-customer-uses"
            inputMode="numeric"
            value={form.maxUsesPerCustomer}
            onChange={(event) =>
              set({ maxUsesPerCustomer: event.target.value.replace(/\D/g, "").slice(0, 5) })
            }
            className="text-right tabular-nums"
          />
        </Field>
        <Field
          id="pr-priority"
          label="Priority"
          hint="Breaks ties between offers saving the same; higher wins"
        >
          <Input
            id="pr-priority"
            inputMode="numeric"
            value={form.priority}
            onChange={(event) =>
              set({ priority: event.target.value.replace(/\D/g, "").slice(0, 4) })
            }
            className="w-28 text-right tabular-nums"
          />
        </Field>
        <Field id="pr-funding" label="Who pays for it">
          <SelectControl
            id="pr-funding"
            value={form.fundingSource}
            onChange={(value) =>
              set({ fundingSource: value as PromotionFundingSource, funder: null })
            }
            placeholder="Funding"
            options={PROMOTION_FUNDING_SOURCES.map((source) => ({
              value: source,
              label: FUNDING_SOURCE_LABELS[source],
            }))}
          />
        </Field>
        {form.fundingSource !== "shop" ? (
          <>
            <Field
              id="pr-funder"
              label={FUNDER_LABEL[form.fundingSource]}
              hint={
                form.fundingSource === "bank" || form.fundingSource === "mfs" ? (
                  <>
                    From the{" "}
                    <Link href={PROMOTION_FUNDERS} className="underline underline-offset-4">
                      funders
                    </Link>{" "}
                    register.
                  </>
                ) : undefined
              }
              required
              error={err("funding.funderId")}
            >
              <EntityPicker<{ id: string; name: string }>
                id="pr-funder"
                value={form.funder}
                onChange={(funder) => set({ funder })}
                search={funderSearch(form.fundingSource)}
                getKey={(value) => value.id}
                renderOption={(value) => value.name}
                renderValue={(value) => value.name || "Chosen"}
                placeholder="Search"
                queryKey={["promotion-funder", form.fundingSource]}
              />
            </Field>
            <Field
              id="pr-share"
              label="Their share (%)"
              hint="Of every discount, claimed from them"
              required
              error={err("funding.shareBp")}
            >
              <Input
                id="pr-share"
                inputMode="decimal"
                value={form.fundingShare}
                onChange={(event) => set({ fundingShare: event.target.value })}
                className="w-28 text-right tabular-nums"
              />
            </Field>
            <Field
              id="pr-funder-cap"
              label="Most they pay in all"
              hint="Their share stops here, and so does the offer"
              error={err("funding.campaignCapPaisa")}
            >
              <MoneyInput
                id="pr-funder-cap"
                value={form.funderCampaignCap}
                onChange={(funderCampaignCap) => set({ funderCampaignCap })}
              />
            </Field>
            <Field
              id="pr-funder-customer-cap"
              label="Most they pay per customer"
              hint="Members-only offers"
              error={err("funding.perCustomerCapPaisa")}
            >
              <MoneyInput
                id="pr-funder-customer-cap"
                value={form.funderCustomerCap}
                onChange={(funderCustomerCap) => set({ funderCustomerCap })}
              />
            </Field>
          </>
        ) : null}
      </FormSection>
    </FormLayout>
  );
}
