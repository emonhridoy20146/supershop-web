"use client";

import {
  MANUAL_SUPPLIER_CLAIM_TYPES,
  uuidv7,
  type GoodsReceiptListItemDto,
  type Paisa,
  type PurchaseReturnDto,
  type SupplierClaimDto,
  type SupplierClaimType,
  type SupplierDto,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { searchSuppliers, useProcurementMutation } from "./api";
import { CLAIM_TYPE_LABELS, claimRefLabel, claimRefOf } from "./trade-model";

const route = (id: string) => `/purchasing/claims/${id}`;

/** A document of the supplier's the claim can be about: "goods_receipt:<id>". */
function useClaimDocuments(supplierId: string | null) {
  return useQuery({
    queryKey: ["procurement", "claim-documents", supplierId],
    queryFn: async () => {
      const query = { supplierId, status: "posted", pageSize: 50, sort: "-businessDate" };
      const [receipts, returns] = await Promise.all([
        api.list<GoodsReceiptListItemDto>("/goods-receipts", { query }),
        api.list<PurchaseReturnDto>("/purchase-returns", { query }),
      ]);
      return [
        ...receipts.data.map((receipt) => ({
          value: `goods_receipt:${receipt.id}`,
          label: `Goods receipt ${receipt.number ?? ""} · ${formatDate(receipt.businessDate)}${receipt.supplierInvoiceNo ? ` · bill ${receipt.supplierInvoiceNo}` : ""}`,
        })),
        ...returns.data.map((entry) => ({
          value: `purchase_return:${entry.id}`,
          label: `Purchase return ${entry.number ?? ""} · ${formatDate(entry.businessDate)}`,
        })),
      ];
    },
    enabled: supplierId !== null,
  });
}

/** SRM-05: raise a claim on a supplier for the acting branch, optionally about one document. */
export function ClaimForm({
  supplierId,
  refType,
  refId,
}: {
  supplierId?: string;
  refType?: string;
  refId?: string;
}) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useProcurementMutation<SupplierClaimDto>();
  const [id] = useState(uuidv7);
  const preset = useQuery({
    queryKey: ["suppliers", "one", supplierId ?? ""],
    queryFn: () => api.get<SupplierDto>(`/suppliers/${supplierId ?? ""}`),
    enabled: Boolean(supplierId),
  });
  const [chosen, setChosen] = useState<SupplierRefDto | null>(null);
  const supplier =
    chosen ??
    (preset.data ? { id: preset.data.id, code: preset.data.code, name: preset.data.name } : null);
  const [type, setType] = useState<SupplierClaimType | "">("");
  const [about, setAbout] = useState(
    refType && refId && claimRefOf(`${refType}:${refId}`) ? `${refType}:${refId}` : "",
  );
  const [saved, setSaved] = useState(false);
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const documents = useClaimDocuments(supplier?.id ?? null);
  const ref = claimRefOf(about);

  return (
    <>
      <PageHeader
        title="New supplier claim"
        breadcrumbs={[{ label: "Claims", href: "/purchasing/claims" }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!supplier) problems.supplier = "Choose the supplier";
          if (!type) problems.type = "Choose what the claim is for";
          if (amount === null || amount <= 0) problems.amount = "Enter the amount claimed";
          if (description.trim() === "") problems.description = "Describe what happened";
          setErrors(problems);
          if (Object.keys(problems).length > 0 || !supplier || !type || amount === null) return;
          mutation.mutate(
            {
              method: "post",
              path: "/supplier-claims",
              body: {
                id,
                supplierId: supplier.id,
                type,
                refType: ref?.refType ?? null,
                refId: ref?.refId ?? null,
                amountPaisa: amount,
                description: description.trim(),
              },
            },
            {
              onSuccess: (claim) => {
                setSaved(true);
                toast.success(`Claim ${claim.number} raised`);
                router.push(route(claim.id));
              },
            },
          );
        }}
        dirty={
          !saved &&
          (Boolean(chosen ?? preset.data) || type !== "" || amount !== null || description !== "")
        }
        pending={mutation.isPending}
        submitLabel="Raise claim"
        onCancel={() => router.back()}
        error={<FormError message={mutation.isError ? errorMessage(mutation.error) : null} />}
      >
        <FormSection
          title="Claim"
          description={`Raised for ${activeBranch?.name ?? "the branch you are working in"}; someone with authority accepts or rejects it once the supplier answers.`}
        >
          <Field id="claim-supplier" label="Supplier" required error={errors.supplier}>
            <EntityPicker<SupplierListItemDto | SupplierRefDto>
              create={CREATE_SUPPLIER}
              id="claim-supplier"
              value={supplier}
              onChange={(value) => {
                setChosen(value ? { id: value.id, code: value.code, name: value.name } : null);
                setAbout("");
              }}
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{value.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
                </span>
              )}
              renderValue={(value) => value.name}
              placeholder="Search suppliers"
              queryKey={["procurement", "suppliers", "search"]}
            />
          </Field>
          <Field id="claim-type" label="Kind" required error={errors.type}>
            <SelectControl
              id="claim-type"
              value={type}
              onChange={(value) => setType(value as SupplierClaimType)}
              placeholder="Choose"
              invalid={Boolean(errors.type)}
              options={MANUAL_SUPPLIER_CLAIM_TYPES.map((value) => ({
                value,
                label: CLAIM_TYPE_LABELS[value],
              }))}
            />
          </Field>
          <Field
            id="claim-about"
            label="About"
            hint={
              supplier ? "Optional: the receipt or return it concerns" : "Choose the supplier first"
            }
          >
            <SelectControl
              id="claim-about"
              value={about}
              onChange={setAbout}
              placeholder={documents.isFetching ? "Loading documents…" : "No particular document"}
              noneLabel="No particular document"
              disabled={!supplier}
              options={[
                ...(documents.data ?? []),
                ...(about && !(documents.data ?? []).some((entry) => entry.value === about)
                  ? [
                      {
                        value: about,
                        label: `${ref ? claimRefLabel(ref.refType) : "Document"} (chosen)`,
                      },
                    ]
                  : []),
              ]}
            />
          </Field>
          <Field id="claim-amount" label="Amount claimed" required error={errors.amount}>
            <MoneyInput id="claim-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field
            id="claim-description"
            label="What happened"
            required
            error={errors.description}
            className="md:col-span-2"
          >
            <Textarea
              id="claim-description"
              value={description}
              maxLength={1000}
              placeholder="e.g. 12 cartons crushed in transit; photos sent to the supplier"
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}
