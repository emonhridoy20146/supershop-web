"use client";

import { uuidv7, type ExpenseCategoryDto } from "@supershop/shared";
import { Pencil, Plus, Tags } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { SelectControl } from "@/features/settings/form-controls";
import { expenseAccounts, useChartAccounts, useExpenseCategories, useLedgerMutation } from "./api";

export function ExpenseCategoryForm({
  category,
  onDone,
  onSaved,
}: {
  category: ExpenseCategoryDto | null;
  onDone: () => void;
  /** A new record, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: { id: string; name: string }) => void;
}) {
  const { can } = useSession();
  const mutation = useLedgerMutation();
  const accounts = useChartAccounts();
  const choices = expenseAccounts(accounts.data ?? []);
  const [id] = useState(() => uuidv7());
  const [name, setName] = useState(category?.name ?? "");
  const [accountId, setAccountId] = useState(category?.account.id ?? "");
  const [active, setActive] = useState(category?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!name.trim()) problems.name = "Enter a name";
    if (!accountId) problems.account = "Choose the expense account";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setFormError(null);
    const body = category
      ? {
          ...(name.trim() !== category.name ? { name: name.trim() } : {}),
          ...(accountId !== category.account.id ? { accountId } : {}),
          ...(active !== category.isActive ? { isActive: active } : {}),
        }
      : { id, name: name.trim(), accountId };
    if (category && Object.keys(body).length === 0) return onDone();
    mutation.mutate(
      category
        ? { method: "patch", path: `/expense-categories/${category.id}`, body }
        : { method: "post", path: "/expense-categories", body },
      {
        onSuccess: () => {
          toast.success(category ? "Category saved" : "Category added");
          if (!category) onSaved?.({ id, name: name.trim() });
          onDone();
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{category ? `Edit ${category.name}` : "Add an expense category"}</DialogTitle>
        <DialogDescription>
          Each category posts to an expense account of the chart, so the profit and loss shows it on
          its own line.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="category-name" label="Name" required error={errors.name}>
        <Input
          id="category-name"
          maxLength={80}
          value={name}
          aria-invalid={errors.name ? true : undefined}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Generator fuel"
        />
      </Field>
      <Field
        id="category-account"
        label="Expense account"
        required
        error={errors.account}
        hint={
          can("account.manage") ? (
            <>
              Missing one?{" "}
              <Link href="/accounting/accounts" className="underline">
                Add it to the chart of accounts
              </Link>
            </>
          ) : undefined
        }
      >
        <SelectControl
          id="category-account"
          value={accountId}
          onChange={setAccountId}
          placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
          options={choices.map((account) => ({
            value: account.id,
            label: `${account.code} · ${account.name}`,
          }))}
          invalid={Boolean(errors.account)}
        />
      </Field>
      {category ? (
        <div className="flex items-start justify-between gap-3 rounded-md border p-3">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="category-active">In use</Label>
            <span className="text-xs text-muted-foreground">
              Switched off, it keeps its expenses but is not offered for new ones.
            </span>
          </div>
          <Switch id="category-active" checked={active} onCheckedChange={setActive} />
        </div>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : category ? "Save" : "Add category"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ACC-03: the kinds of expense the shop records, each on an expense account. */
export function ExpenseCategories() {
  const { can } = useSession();
  const categories = useExpenseCategories();
  const [target, setTarget] = useState<ExpenseCategoryDto | "new" | null>(null);
  const [open, setOpen] = useState(false);
  const manage = can("expense.manage");
  const edit = (next: ExpenseCategoryDto | "new") => {
    setTarget(next);
    setOpen(true);
  };
  const rows = [...(categories.data ?? [])].sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "en"),
  );
  return (
    <>
      <PageHeader
        title="Expense categories"
        description="Rent, salaries, utilities and the rest. The first four are created for you; add the ones your shop needs."
        primaryAction={
          manage ? (
            <Button onClick={() => edit("new")}>
              <Plus aria-hidden />
              Add category
            </Button>
          ) : undefined
        }
      />
      {categories.isPending ? (
        <PageSkeleton />
      ) : categories.isError ? (
        <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="No categories"
          description="Add the kinds of expense the shop pays."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Expense categories</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Category</TableHead>
                <TableHead>Posts to</TableHead>
                <TableHead>Status</TableHead>
                {manage ? (
                  <TableHead className="w-12">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((category) => (
                <TableRow key={category.id}>
                  <TableCell className="font-medium">{category.name}</TableCell>
                  <TableCell className="text-sm">
                    <span className="font-mono">{category.account.code}</span>{" "}
                    {category.account.name}
                  </TableCell>
                  <TableCell>
                    {category.isActive ? (
                      <Badge tone="success">In use</Badge>
                    ) : (
                      <Badge tone="warning">Off</Badge>
                    )}
                  </TableCell>
                  {manage ? (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${category.name}`}
                        onClick={() => edit(category)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {target ? (
            <ExpenseCategoryForm
              key={target === "new" ? "new" : target.id}
              category={target === "new" ? null : target}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
