"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  bankAccountNumberSchema,
  bdMobileSchema,
  MFS_PROVIDER_LABELS,
  MFS_PROVIDERS,
  routingNumberSchema,
  textSchema,
  uuidv7,
  type MfsProvider,
  type SupplierAccountDto,
  type SupplierDto,
} from "@supershop/shared";
import { Landmark, MoreHorizontal, Plus, Smartphone, Star, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { EmptyState } from "@/components/states";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { formatPhone } from "@/lib/format";
import { useSupplierAccountMutation } from "./api";

function providerLabel(account: SupplierAccountDto): string {
  return account.type === "mfs"
    ? (MFS_PROVIDER_LABELS[account.provider as MfsProvider] ?? account.provider)
    : account.provider;
}

/** Account numbers are shown in full only to people who manage suppliers (06 §10). */
function accountNumber(account: SupplierAccountDto): string {
  return account.type === "mfs" ? formatPhone(account.accountNo) : account.accountNo;
}

const formSchema = z
  .object({
    type: z.enum(["bank", "mfs"]),
    bankName: z.string(),
    branchName: z.string(),
    routingNo: z.string(),
    provider: z.string(),
    accountName: textSchema(120),
    accountNo: z.string(),
    isDefault: z.boolean(),
  })
  .superRefine((values, ctx) => {
    const check = (schema: z.ZodType, value: string, path: string) => {
      const result = schema.safeParse(value);
      if (!result.success)
        ctx.addIssue({
          code: "custom",
          path: [path],
          message: result.error.issues[0]?.message ?? "Check this field",
        });
    };
    if (values.type === "bank") {
      check(textSchema(100), values.bankName, "bankName");
      check(textSchema(100), values.branchName, "branchName");
      check(routingNumberSchema, values.routingNo, "routingNo");
      check(bankAccountNumberSchema, values.accountNo, "accountNo");
    } else {
      check(z.enum(MFS_PROVIDERS, { error: "Choose a wallet" }), values.provider, "provider");
      check(bdMobileSchema, values.accountNo, "accountNo");
    }
  });
type FormValues = z.input<typeof formSchema>;

const BLANK: FormValues = {
  type: "bank",
  bankName: "",
  branchName: "",
  routingNo: "",
  provider: "",
  accountName: "",
  accountNo: "",
  isDefault: false,
};

function AddAccountDialog({
  supplier,
  open,
  onOpenChange,
}: {
  supplier: SupplierDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = useSupplierAccountMutation(supplier.id);
  const [id, setId] = useState(() => uuidv7());
  const [formError, setFormError] = useState<string | null>(null);
  const first = supplier.accounts.every((account) => !account.isActive);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { ...BLANK, isDefault: first },
  });
  const { errors, isSubmitting } = form.formState;
  const { setValue } = form;
  // The first account of a supplier starts as its default; later ones do not.
  useEffect(() => {
    if (open) setValue("isDefault", first);
  }, [open, first, setValue]);
  const type = useWatch({ control: form.control, name: "type" });

  const close = (next: boolean) => {
    if (!next) {
      form.reset({ ...BLANK, isDefault: first });
      setFormError(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const body =
      values.type === "bank"
        ? {
            id,
            type: "bank",
            bankName: values.bankName,
            branchName: values.branchName,
            accountName: values.accountName,
            accountNo: values.accountNo,
            routingNo: values.routingNo,
            isDefault: values.isDefault,
          }
        : {
            id,
            type: "mfs",
            provider: values.provider,
            accountName: values.accountName,
            accountNo: values.accountNo,
            isDefault: values.isDefault,
          };
    try {
      await mutation.mutateAsync({ add: body });
      toast.success("Payout account added");
      close(false);
    } catch (error) {
      setFormError(
        applyServerErrors(error, form.setError, [
          "bankName",
          "branchName",
          "routingNo",
          "provider",
          "accountName",
          "accountNo",
        ]),
      );
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Add payout account</DialogTitle>
            <DialogDescription>
              Where {supplier.name} is paid. The account number cannot be changed later; add a new
              account instead.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          <Field id="account-type" label="Paid by" required>
            <Controller
              control={form.control}
              name="type"
              render={({ field }) => (
                <SelectControl
                  id="account-type"
                  value={field.value}
                  onChange={(next) => {
                    field.onChange(next);
                    form.clearErrors();
                  }}
                  placeholder="Choose"
                  options={[
                    { value: "bank", label: "Bank transfer" },
                    { value: "mfs", label: "Mobile wallet (bKash, Nagad …)" },
                  ]}
                />
              )}
            />
          </Field>
          {type === "bank" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field id="account-bank" label="Bank" required error={errors.bankName?.message}>
                <Input
                  {...describedBy("account-bank", errors.bankName?.message)}
                  {...form.register("bankName")}
                  maxLength={100}
                  autoComplete="off"
                />
              </Field>
              <Field id="account-branch" label="Branch" required error={errors.branchName?.message}>
                <Input
                  {...describedBy("account-branch", errors.branchName?.message)}
                  {...form.register("branchName")}
                  maxLength={100}
                  autoComplete="off"
                />
              </Field>
            </div>
          ) : (
            <Field id="account-provider" label="Wallet" required error={errors.provider?.message}>
              <Controller
                control={form.control}
                name="provider"
                render={({ field }) => (
                  <SelectControl
                    id="account-provider"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Choose a wallet"
                    options={MFS_PROVIDERS.map((provider) => ({
                      value: provider,
                      label: MFS_PROVIDER_LABELS[provider],
                    }))}
                    invalid={Boolean(errors.provider)}
                    describedById={errors.provider ? "account-provider-error" : undefined}
                  />
                )}
              />
            </Field>
          )}
          <Field
            id="account-name"
            label="Account name"
            required
            hint="The name the account is held in."
            error={errors.accountName?.message}
          >
            <Input
              {...describedBy("account-name", errors.accountName?.message)}
              {...form.register("accountName")}
              maxLength={120}
              autoComplete="off"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field
              id="account-number"
              label={type === "bank" ? "Account number" : "Wallet number"}
              required
              hint={type === "bank" ? "6 to 20 digits" : "e.g. 01712-345678"}
              error={errors.accountNo?.message}
            >
              <Input
                {...describedBy("account-number", errors.accountNo?.message)}
                {...form.register("accountNo")}
                inputMode="numeric"
                autoComplete="off"
                className="font-mono"
              />
            </Field>
            {type === "bank" ? (
              <Field
                id="account-routing"
                label="Routing number"
                required
                hint="9 digits, printed on the cheque"
                error={errors.routingNo?.message}
              >
                <Input
                  {...describedBy("account-routing", errors.routingNo?.message)}
                  {...form.register("routingNo")}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={11}
                  className="font-mono"
                />
              </Field>
            ) : null}
          </div>
          <Controller
            control={form.control}
            name="isDefault"
            render={({ field }) => (
              <SwitchRow
                id="account-default"
                label="Default account"
                description="Offered first when a payment is recorded."
                checked={field.value}
                onCheckedChange={field.onChange}
              />
            )}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? "Adding…" : "Add account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** PAY-10: the supplier's bank accounts (with routing number) and mobile wallets. */
export function SupplierAccountsTab({
  supplier,
  canManage,
}: {
  supplier: SupplierDto;
  canManage: boolean;
}) {
  const mutation = useSupplierAccountMutation(supplier.id);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<SupplierAccountDto | null>(null);
  const accounts = [...supplier.accounts].sort(
    (left, right) =>
      Number(right.isActive) - Number(left.isActive) ||
      Number(right.isDefault) - Number(left.isDefault),
  );
  const canAdd = canManage && supplier.isActive;

  const addButton = canAdd ? (
    <Button variant="outline" onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      Add account
    </Button>
  ) : null;

  return (
    <div className="flex max-w-240 flex-col gap-3">
      {accounts.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={Landmark}
            title="No payout accounts yet"
            description="Add the bank account or mobile wallet this supplier is paid into."
            action={addButton}
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Payments above ৳1 lakh must go through a bank to keep the input VAT credit.
            </p>
            {addButton}
          </div>
          <ul className="flex flex-col gap-2" aria-label="Payout accounts">
            {accounts.map((account) => {
              const Icon = account.type === "bank" ? Landmark : Smartphone;
              return (
                <li
                  key={account.id}
                  className="flex items-center gap-3 rounded-lg border bg-card p-4"
                >
                  <Icon
                    className="hidden size-5 shrink-0 text-muted-foreground sm:block"
                    aria-hidden
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {providerLabel(account)}
                      {account.isDefault && account.isActive ? (
                        <Badge tone="primary">
                          <Star aria-hidden />
                          Default
                        </Badge>
                      ) : null}
                      {account.isActive ? null : <Badge>Removed</Badge>}
                    </span>
                    <span className="font-mono text-sm">{accountNumber(account)}</span>
                    <span className="text-sm text-muted-foreground">
                      {account.accountName}
                      {account.branchName ? ` · ${account.branchName}` : ""}
                      {account.routingNo ? ` · routing ${account.routingNo}` : ""}
                    </span>
                  </div>
                  {canManage && account.isActive ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${providerLabel(account)} ${account.accountNo}`}
                        >
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {account.isDefault ? null : (
                          <DropdownMenuItem
                            onSelect={() =>
                              mutation.mutate(
                                { accountId: account.id, update: { isDefault: true } },
                                {
                                  onSuccess: () => toast.success("Default account changed"),
                                  onError: (error) => toast.error(errorMessage(error)),
                                },
                              )
                            }
                          >
                            <Star aria-hidden />
                            Make default
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem destructive onSelect={() => setRemoving(account)}>
                          <Trash2 aria-hidden />
                          Remove
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <AddAccountDialog supplier={supplier} open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this payout account?"
        description={
          removing
            ? `${providerLabel(removing)} ${accountNumber(removing)} can no longer be chosen for payments. Payments already made to it stay on record.`
            : undefined
        }
        confirmLabel="Remove account"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (!removing) return;
          mutation.mutate(
            { accountId: removing.id, deactivate: true },
            {
              onSuccess: () => {
                toast.success("Payout account removed");
                setRemoving(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </div>
  );
}
