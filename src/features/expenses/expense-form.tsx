"use client";

import {
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  EXPENSE_KIND_LABELS,
  EXPENSE_KINDS,
  paisa,
  uuidv7,
  type CashAccountDto,
  type ExpenseDto,
  type ExpenseKind,
  type Paisa,
  type UserListItemDto,
} from "@supershop/shared";
import { FileText, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { CostCentreSelect } from "@/features/finance/cost-centres";
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { useExpenseCategories, useLedgerMutation } from "./api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const searchStaff = async (q: string) =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

export interface ExpenseDraft {
  readonly kind: ExpenseKind;
  readonly categoryId: string;
  readonly amountPaisa: number | null;
  readonly account: Pick<CashAccountDto, "type" | "balancePaisa"> | null;
  readonly businessDate: string;
  readonly staffUserId: string | null;
}

/** What is missing or wrong before an expense is sent; the server checks again. */
export function expenseProblems(draft: ExpenseDraft, today: string): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!draft.categoryId) problems.category = "Choose the category";
  if (draft.amountPaisa === null || draft.amountPaisa <= 0) problems.amount = "Enter the amount";
  else if (
    draft.account &&
    (draft.account.type === "safe" || draft.account.type === "mfs") &&
    draft.amountPaisa > draft.account.balancePaisa
  )
    problems.amount = "More than the account holds";
  if (!draft.account) problems.account = "Choose where the money comes from";
  if (draft.kind !== "expense" && !draft.staffUserId) problems.staff = "Choose the staff member";
  if (draft.businessDate > today) problems.date = "Not in the future";
  return problems;
}

/** ACC-03/08: record an expense, a salary or a staff advance at the acting branch. */
export function ExpenseNew() {
  const router = useRouter();
  const { activeBranch, can } = useSession();
  const mutation = useLedgerMutation();
  const categories = useExpenseCategories();
  const accounts = useCashAccounts(activeBranch ? { branchId: activeBranch.id } : {});
  const today = businessDateOf(new Date());
  const [id] = useState(() => uuidv7());
  const [kind, setKind] = useState<ExpenseKind>("expense");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [accountId, setAccountId] = useState("");
  const [date, setDate] = useState(today);
  const [payee, setPayee] = useState("");
  const [staff, setStaff] = useState<{ id: string; name: string } | null>(null);
  const [note, setNote] = useState("");
  const [costCentreId, setCostCentreId] = useState("");
  const [attachment, setAttachment] = useState<{ id: string; url: string } | null>(null);
  // After the first try, problems follow the fields as they are corrected.
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const usable = (accounts.data ?? []).filter((entry) => entry.isActive);
  const account = usable.find((entry) => entry.id === accountId) ?? null;
  const fromTill = account?.type === "till";
  const active = (categories.data ?? []).filter((category) => category.isActive);
  const forStaff = kind !== "expense";
  const problems = expenseProblems(
    {
      kind,
      categoryId,
      amountPaisa: amount,
      account,
      businessDate: fromTill ? today : date,
      staffUserId: staff?.id ?? null,
    },
    today,
  );
  const errors: Record<string, string> = tried ? problems : {};

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0 || !account || amount === null) return;
    setFormError(null);
    mutation
      .mutateAsync({
        method: "post",
        path: "/expenses",
        body: {
          id,
          kind,
          categoryId,
          amountPaisa: amount,
          cashAccountId: account.id,
          businessDate: fromTill ? today : date,
          ...(!forStaff && payee.trim() ? { payee: payee.trim() } : {}),
          ...(forStaff && staff ? { staffUserId: staff.id } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(!forStaff && costCentreId ? { costCentreId } : {}),
          ...(attachment ? { attachmentFileId: attachment.id } : {}),
        },
      })
      .then(
        (saved) => {
          const expense = saved as ExpenseDto;
          toast.success(`${expense.number} recorded`);
          router.push(`/expenses/${expense.id}`);
        },
        (error: unknown) => setFormError(errorMessage(error)),
      );
  };

  return (
    <>
      <PageHeader
        title="Record an expense"
        description={`At ${activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "the acting branch"}. The money leaves the account you choose and the expense is posted to the books.`}
        breadcrumbs={[{ label: "Expenses", href: "/expenses" }, { label: "New expense" }]}
      />
      {categories.data && active.length === 0 ? (
        <Alert tone="warning" title="No expense category in use" className="mb-4">
          {can("expense.manage") ? (
            <>
              Add one with the “+” beside Category, or under{" "}
              <Link href="/expenses/categories" className="underline">
                Categories
              </Link>
              .
            </>
          ) : (
            "Ask a manager to add the shop's expense categories first."
          )}
        </Alert>
      ) : null}
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={amount !== null || categoryId !== "" || payee !== "" || staff !== null}
        pending={mutation.isPending}
        submitLabel="Record expense"
        onCancel={() => router.push("/expenses")}
        error={<FormError message={formError} />}
      >
        <FormSection title="What was paid">
          <Field id="expense-kind" label="Kind">
            <SelectControl
              id="expense-kind"
              value={kind}
              onChange={(value) => {
                setKind(value as ExpenseKind);
              }}
              placeholder="Kind"
              options={EXPENSE_KINDS.map((value) => ({
                value,
                label: EXPENSE_KIND_LABELS[value],
              }))}
            />
          </Field>
          <Field
            id="expense-category"
            label="Category"
            required
            error={errors.category}
            hint={
              kind === "staff_advance"
                ? "An advance is owed back by the staff member; the category says what it was for."
                : undefined
            }
          >
            <WithQuickCreate
              entity="expenseCategory"
              onCreated={(created) => setCategoryId(created.id)}
            >
              <SelectControl
                id="expense-category"
                value={categoryId}
                onChange={setCategoryId}
                placeholder={categories.isPending ? "Loading…" : "Choose a category"}
                options={active.map((category) => ({ value: category.id, label: category.name }))}
                invalid={Boolean(errors.category)}
              />
            </WithQuickCreate>
          </Field>
          <Field id="expense-amount" label="Amount" required error={errors.amount}>
            <MoneyInput id="expense-amount" value={amount} onChange={setAmount} />
          </Field>
          {forStaff ? (
            <Field
              id="expense-staff"
              label="Staff member"
              required
              error={errors.staff}
              hint={can("user.view") ? undefined : "Needs permission to view users"}
            >
              <EntityPicker<UserListItemDto>
                id="expense-staff"
                value={null}
                onChange={(value) => setStaff(value ? { id: value.id, name: value.name } : null)}
                search={searchStaff}
                getKey={(value) => value.id}
                renderOption={(value) => (
                  <span className="flex flex-col">
                    <span>{value.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {value.roles.map((role) => role.name).join(", ") || "No role"}
                    </span>
                  </span>
                )}
                renderValue={(value) => value.name}
                placeholder={staff?.name ?? "Search staff"}
                queryKey={["users", "picker"]}
                invalid={Boolean(errors.staff)}
                disabled={!can("user.view")}
              />
            </Field>
          ) : (
            <Field id="expense-payee" label="Paid to" hint="The landlord, the electricity office…">
              <Input
                id="expense-payee"
                maxLength={120}
                value={payee}
                onChange={(event) => setPayee(event.target.value)}
              />
            </Field>
          )}
        </FormSection>
        <FormSection title="Where the money came from">
          <Field
            id="expense-account"
            label="Paid from"
            required
            error={errors.account}
            hint={
              account ? (
                <>
                  Holds <Money value={paisa(account.balancePaisa)} />
                  {fromTill ? " · leaves your open drawer, dated today" : ""}
                </>
              ) : undefined
            }
          >
            <WithQuickCreate entity="cashAccount" onCreated={(created) => setAccountId(created.id)}>
              <SelectControl
                id="expense-account"
                value={accountId}
                onChange={setAccountId}
                placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
                options={usable.map((entry) => ({
                  value: entry.id,
                  label: `${cashAccountLabel(entry)} (${CASH_ACCOUNT_TYPE_LABELS[entry.type].toLowerCase()})`,
                }))}
                invalid={Boolean(errors.account)}
              />
            </WithQuickCreate>
          </Field>
          <Field
            id="expense-date"
            label="Date"
            error={errors.date}
            hint={fromTill ? "Cash from a till is paid today" : undefined}
          >
            <Input
              id="expense-date"
              type="date"
              value={fromTill ? today : date}
              max={today}
              disabled={fromTill}
              onChange={(event) => setDate(event.target.value || today)}
            />
          </Field>
          {forStaff ? null : (
            <Field
              id="expense-centre"
              label="Cost centre"
              hint="Optional: the department it is charged to"
            >
              <CostCentreSelect
                id="expense-centre"
                value={costCentreId}
                branchId={activeBranch?.id ?? null}
                onChange={setCostCentreId}
              />
            </Field>
          )}
          <Field id="expense-note" label="Note" className="md:col-span-2">
            <Textarea
              id="expense-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-2 md:col-span-2">
            <span className="text-sm font-medium">Receipt or bill</span>
            <div className="flex flex-wrap items-center gap-3">
              {attachment ? (
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  <FileText className="size-4" aria-hidden />
                  Attached file
                </a>
              ) : null}
              <ImageUploadButton
                purpose="document_attachment"
                onUploaded={(file) => setAttachment({ id: file.id, url: file.url })}
              >
                {attachment ? "Replace file" : "Attach a photo of the bill"}
              </ImageUploadButton>
              {attachment ? (
                <Button variant="ghost" onClick={() => setAttachment(null)}>
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">JPEG, PNG or PDF up to 10 MB.</p>
          </div>
        </FormSection>
      </FormLayout>
    </>
  );
}
