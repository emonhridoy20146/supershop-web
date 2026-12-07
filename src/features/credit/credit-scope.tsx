"use client";

import {
  CREDIT_ACCOUNT_TYPE_LABELS,
  CREDIT_ACCOUNT_TYPES,
  formatBDT,
  paisa,
  SALE_CHANNELS,
  type CreditAccountDto,
  type CreditAccountType,
  type Paisa,
  type SaleChannel,
} from "@supershop/shared";
import { Field } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";

/** CRD-13/14: who the account is for, where it may buy on credit, and how much per bill. */
export interface CreditScope {
  readonly accountType: CreditAccountType;
  /** Empty: every branch. */
  readonly allowedBranchIds: readonly string[];
  readonly allowedChannels: readonly SaleChannel[];
  readonly maxPerSalePaisa: Paisa | null;
}

export const CHANNEL_LABELS: Readonly<Record<SaleChannel, string>> = {
  pos: "At the counter",
  online: "Online orders",
  b2b: "Business sales",
};

export const DEFAULT_SCOPE: CreditScope = {
  accountType: "household",
  allowedBranchIds: [],
  allowedChannels: [...SALE_CHANNELS],
  maxPerSalePaisa: null,
};

export function scopeOf(account: CreditAccountDto): CreditScope {
  return {
    accountType: account.accountType ?? "household",
    allowedBranchIds: account.allowedBranchIds ?? [],
    allowedChannels: account.allowedChannels ?? [...SALE_CHANNELS],
    maxPerSalePaisa: account.maxPerSalePaisa == null ? null : paisa(account.maxPerSalePaisa),
  };
}

export function scopeProblems(scope: CreditScope): Record<string, string> {
  return scope.allowedChannels.length === 0 ? { channels: "Allow at least one" } : {};
}

/** The scope in plain words, for the account page and the list. */
export function describeScope(
  scope: CreditScope,
  branchName: (id: string) => string,
): { branches: string; channels: string; perBill: string } {
  return {
    branches:
      scope.allowedBranchIds.length === 0
        ? "Every branch"
        : scope.allowedBranchIds.map(branchName).join(", "),
    channels:
      scope.allowedChannels.length === SALE_CHANNELS.length
        ? "At the counter and online"
        : scope.allowedChannels.map((channel) => CHANNEL_LABELS[channel]).join(", "),
    perBill:
      scope.maxPerSalePaisa === null
        ? "No limit per bill"
        : `Up to ${formatBDT(scope.maxPerSalePaisa)} per bill`,
  };
}

export function CreditScopeFields({
  idPrefix,
  value,
  onChange,
  errors,
}: {
  idPrefix: string;
  value: CreditScope;
  onChange: (next: CreditScope) => void;
  errors: Record<string, string>;
}) {
  const { me, activeBranch } = useSession();
  const known = new Set(me.branches.map((branch) => branch.id));
  const others = value.allowedBranchIds.filter((id) => !known.has(id));
  const every = value.allowedBranchIds.length === 0;
  const toggleBranch = (id: string, on: boolean) =>
    onChange({
      ...value,
      allowedBranchIds: on
        ? [...value.allowedBranchIds, id]
        : value.allowedBranchIds.filter((entry) => entry !== id),
    });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${idPrefix}-type`} label="Account type">
          <SelectControl
            id={`${idPrefix}-type`}
            value={value.accountType}
            onChange={(type) => onChange({ ...value, accountType: type as CreditAccountType })}
            placeholder="Account type"
            options={CREDIT_ACCOUNT_TYPES.map((type) => ({
              value: type,
              label: CREDIT_ACCOUNT_TYPE_LABELS[type],
            }))}
          />
        </Field>
        <Field
          id={`${idPrefix}-max`}
          label="Most per bill"
          hint="Leave empty for no per-bill maximum. No manager can go over it."
        >
          <MoneyInput
            id={`${idPrefix}-max`}
            value={value.maxPerSalePaisa}
            onChange={(max) => onChange({ ...value, maxPerSalePaisa: max })}
          />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Branches</legend>
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${idPrefix}-every`}
            checked={every}
            onCheckedChange={(checked) =>
              onChange({
                ...value,
                allowedBranchIds:
                  checked === true
                    ? []
                    : [activeBranch?.id ?? me.branches[0]?.id ?? ""].filter(Boolean),
              })
            }
          />
          <Label htmlFor={`${idPrefix}-every`} className="font-normal">
            Every branch
          </Label>
        </div>
        {every ? null : (
          <div className="grid gap-2 pl-6 sm:grid-cols-2">
            {me.branches.map((branch) => (
              <div key={branch.id} className="flex items-center gap-2">
                <Checkbox
                  id={`${idPrefix}-branch-${branch.id}`}
                  checked={value.allowedBranchIds.includes(branch.id)}
                  onCheckedChange={(checked) => toggleBranch(branch.id, checked === true)}
                />
                <Label htmlFor={`${idPrefix}-branch-${branch.id}`} className="font-normal">
                  {branch.code} · {branch.name}
                </Label>
              </div>
            ))}
            {others.length > 0 ? (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Also {others.length} branch{others.length === 1 ? "" : "es"} you do not manage; they
                stay allowed.
              </p>
            ) : null}
          </div>
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Where they may buy on credit</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {SALE_CHANNELS.map((channel) => (
            <div key={channel} className="flex items-center gap-2">
              <Checkbox
                id={`${idPrefix}-channel-${channel}`}
                checked={value.allowedChannels.includes(channel)}
                aria-invalid={errors.channels ? true : undefined}
                onCheckedChange={(checked) =>
                  onChange({
                    ...value,
                    allowedChannels:
                      checked === true
                        ? SALE_CHANNELS.filter(
                            (entry) => entry === channel || value.allowedChannels.includes(entry),
                          )
                        : value.allowedChannels.filter((entry) => entry !== channel),
                  })
                }
              />
              <Label htmlFor={`${idPrefix}-channel-${channel}`} className="font-normal">
                {CHANNEL_LABELS[channel]}
              </Label>
            </div>
          ))}
        </div>
        {errors.channels ? (
          <p role="alert" className="text-sm text-destructive-strong">
            {errors.channels}
          </p>
        ) : null}
      </fieldset>
    </div>
  );
}
