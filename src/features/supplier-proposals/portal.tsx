"use client";

import {
  businessDateOf,
  paisa,
  uuidv7,
  type AsnDto,
  type DockBranchDto,
  type DockSlot,
  type PortalCatalogItemDto,
  type DockAppointmentDto,
  type FileDto,
  type Paisa,
  type PortalPriceListDto,
  type ProductProposalDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CalendarPlus,
  ImagePlus,
  PackagePlus,
  Plus,
  Send,
  Tags,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describedBy, Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import {
  NO_BRANCH,
  portalKeys,
  usePortalDocument,
  usePortalList,
} from "@/features/supplier-portal/api";
import { PortalList, Title } from "@/features/supplier-portal/pages";
import { usePortalCan } from "@/features/supplier-portal/shell";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { DockBookingForm } from "./booking-form";
import {
  addDays,
  closedDaysText,
  costChange,
  DOCK_STATUS,
  PRICE_LIST_STATUS,
  PROPOSAL_STATUS,
} from "./model";

function StatusBadge({
  shown,
}: {
  shown: { label: string; tone: Parameters<typeof Badge>[0]["tone"] };
}) {
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

function Facts({ rows }: { rows: readonly [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-col">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// SUP-13 ------------------------------------------------------------------------------------------

/** SUP-13: the new products the supplier has offered the shop, and what became of them. */
export function PortalProductProposals() {
  const [page, setPage] = useState(1);
  const query = usePortalList<ProductProposalDto>("product-proposals", { page });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Title
          title="New products"
          description="Offer the shop a product it does not stock yet, with photos, the pack, your cost and the MRP. When the shop lists it, it becomes one of your products."
        />
        <Button asChild>
          <Link href="/supplier/product-proposals/new">
            <PackagePlus aria-hidden />
            Propose a product
          </Link>
        </Button>
      </div>
      <PortalList
        caption="Your product proposals"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/product-proposals/${row.id}`}
        columns={[
          { header: "Proposal", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Product", cell: (row) => row.name },
          { header: "Pack", cell: (row) => row.packDescription },
          {
            header: "Your cost",
            align: "right",
            cell: (row) => <Money value={paisa(row.proposedCostPaisa)} />,
          },
          { header: "Status", cell: (row) => <StatusBadge shown={PROPOSAL_STATUS[row.status]} /> },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium break-words">{row.name}</span>
              <StatusBadge shown={PROPOSAL_STATUS[row.status]} />
            </div>
            <span className="text-sm text-muted-foreground">
              <span className="font-mono">{row.number}</span> · {row.packDescription}
            </span>
            <Money value={paisa(row.proposedCostPaisa)} className="text-sm" />
          </>
        )}
        empty={{
          icon: PackagePlus,
          title: "No proposals yet",
          description: "Propose a product and the shop's buyers will review it.",
        }}
      />
    </>
  );
}

type ProposalField =
  | "name"
  | "brand"
  | "barcode"
  | "supplierSku"
  | "packDescription"
  | "shelfLifeDays"
  | "proposedCostPaisa"
  | "proposedMrpPaisa"
  | "categoryHint"
  | "description"
  | "imageFileIds"
  | "form";

/** SUP-13: offer a new product. */
export function PortalProductProposalNew() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const [text, setText] = useState({
    name: "",
    brand: "",
    barcode: "",
    supplierSku: "",
    packDescription: "",
    shelfLifeDays: "",
    categoryHint: "",
    description: "",
  });
  const [cost, setCost] = useState<Paisa | null>(null);
  const [mrp, setMrp] = useState<Paisa | null>(null);
  const [images, setImages] = useState<FileDto[]>([]);
  const [errors, setErrors] = useState<Partial<Record<ProposalField, string>>>({});
  const send = useMutation({
    mutationFn: (body: unknown) =>
      api.post<ProductProposalDto>("/supplier-portal/product-proposals", body, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const set = (key: keyof typeof text) => (value: string) => {
    setText((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const blank = (value: string) => (value.trim() === "" ? null : value.trim());
  const textField = (
    key: keyof typeof text,
    label: string,
    options: {
      required?: boolean;
      hint?: string;
      max?: number;
      mono?: boolean;
      numeric?: boolean;
    } = {},
  ) => (
    <Field
      id={`proposal-${key}`}
      label={label}
      required={options.required}
      hint={options.hint}
      error={errors[key]}
    >
      <Input
        {...describedBy(`proposal-${key}`, errors[key])}
        value={text[key]}
        maxLength={options.max}
        inputMode={options.numeric ? "numeric" : undefined}
        className={options.mono ? "font-mono" : undefined}
        autoComplete="off"
        onChange={(event) => set(key)(event.target.value)}
      />
    </Field>
  );
  return (
    <>
      <Title
        title="Propose a product"
        description="What the shop needs to decide: what it is, the pack, its barcode, your cost and the MRP, with clear photos of the pack."
        back={{ href: "/supplier/product-proposals", label: "New products" }}
      />
      <form
        noValidate
        className="flex flex-col gap-5 rounded-lg border bg-card p-4 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Partial<Record<ProposalField, string>> = {};
          if (!text.name.trim()) problems.name = "Enter the product's name";
          if (!text.packDescription.trim()) problems.packDescription = "Say what one pack is";
          if (cost === null || cost <= 0) problems.proposedCostPaisa = "Enter your cost";
          if (mrp !== null && cost !== null && mrp < cost)
            problems.proposedMrpPaisa = "The MRP is below your cost";
          const shelf = text.shelfLifeDays.trim();
          if (shelf && !/^\d+$/.test(shelf)) problems.shelfLifeDays = "Whole days, e.g. 180";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          send.mutate(
            {
              id,
              name: text.name.trim(),
              brand: blank(text.brand),
              barcode: blank(text.barcode),
              supplierSku: blank(text.supplierSku),
              packDescription: text.packDescription.trim(),
              shelfLifeDays: shelf ? Number(shelf) : null,
              proposedCostPaisa: cost,
              proposedMrpPaisa: mrp,
              categoryHint: blank(text.categoryHint),
              description: blank(text.description),
              imageFileIds: images.map((image) => image.id),
            },
            {
              onSuccess: (created) => {
                toast.success(`Proposal ${created.number} sent`);
                router.push(`/supplier/product-proposals/${created.id}`);
              },
              onError: (failure) => {
                const fields: Partial<Record<ProposalField, string>> = {};
                if (failure instanceof ApiError)
                  for (const issue of failure.fieldErrors) {
                    const key = issue.path.split(".")[0] as ProposalField;
                    fields[key] ??= issue.message;
                  }
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          {textField("name", "Product name", {
            required: true,
            max: 160,
            hint: "As it is printed on the pack, e.g. Crunchy peanut butter 340 g.",
          })}
          {textField("brand", "Brand", { max: 80 })}
          {textField("packDescription", "Pack", {
            required: true,
            max: 120,
            hint: "What one pack is, e.g. 500 g pouch or 12 × 250 ml case.",
          })}
          {textField("barcode", "Barcode", {
            max: 14,
            mono: true,
            numeric: true,
            hint: "The EAN or UPC on the pack, if it has one.",
          })}
          {textField("supplierSku", "Your product code", { max: 40, mono: true })}
          {textField("shelfLifeDays", "Shelf life (days)", {
            numeric: true,
            hint: "From manufacture to expiry. Leave empty if it does not expire.",
          })}
          <Field
            id="proposal-cost"
            label="Your cost"
            required
            hint="Per pack, VAT included, as you would bill it."
            error={errors.proposedCostPaisa}
          >
            <MoneyInput
              {...describedBy("proposal-cost", errors.proposedCostPaisa)}
              value={cost}
              onChange={(value) => {
                setCost(value);
                setErrors((current) => ({ ...current, proposedCostPaisa: undefined }));
              }}
              onInputError={(message) =>
                setErrors((current) => ({ ...current, proposedCostPaisa: message ?? undefined }))
              }
            />
          </Field>
          <Field
            id="proposal-mrp"
            label="MRP"
            hint="The maximum retail price printed on the pack."
            error={errors.proposedMrpPaisa}
          >
            <MoneyInput
              {...describedBy("proposal-mrp", errors.proposedMrpPaisa)}
              value={mrp}
              onChange={(value) => {
                setMrp(value);
                setErrors((current) => ({ ...current, proposedMrpPaisa: undefined }));
              }}
              onInputError={(message) =>
                setErrors((current) => ({ ...current, proposedMrpPaisa: message ?? undefined }))
              }
            />
          </Field>
          {textField("categoryHint", "Where it belongs", {
            max: 120,
            hint: "E.g. Breakfast spreads.",
          })}
        </div>
        <Field id="proposal-description" label="About the product" error={errors.description}>
          <Textarea
            {...describedBy("proposal-description", errors.description)}
            value={text.description}
            maxLength={2000}
            onChange={(event) => set("description")(event.target.value)}
          />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Photos</legend>
          <p className="text-sm text-muted-foreground">
            Up to 6 photos of the pack: front, back with the label, and the barcode.
          </p>
          {images.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Photos added">
              {images.map((image, index) => (
                <li
                  key={image.id}
                  className="flex items-center gap-2 rounded-md border p-2 text-sm"
                >
                  {image.url ? (
                    // Uploaded files are served by the API; next/image cannot optimise them.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={image.url} alt="" className="size-12 rounded object-cover" />
                  ) : null}
                  <span>Photo {index + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove photo ${index + 1}`}
                    onClick={() =>
                      setImages((current) => current.filter((entry) => entry.id !== image.id))
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {images.length < 6 ? (
            <div>
              <ImageUploadButton
                purpose="supplier_document"
                onUploaded={(file) => setImages((current) => [...current, file])}
              >
                <ImagePlus aria-hidden />
                Add a photo
              </ImageUploadButton>
            </div>
          ) : null}
          {errors.imageFileIds ? <FormError message={errors.imageFileIds} /> : null}
        </fieldset>
        {errors.form ? <FormError message={errors.form} /> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" asChild>
            <Link href="/supplier/product-proposals">Cancel</Link>
          </Button>
          <Button type="submit" disabled={send.isPending}>
            <PackagePlus aria-hidden />
            Send the proposal
          </Button>
        </div>
      </form>
    </>
  );
}

/** SUP-13: one proposal — what was sent, its photos, and the shop's answer. */
export function PortalProductProposalPage({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [withdrawing, setWithdrawing] = useState(false);
  const proposal = usePortalDocument<ProductProposalDto>("product-proposals", id);
  const withdraw = useMutation({
    mutationFn: () => api.post(`/supplier-portal/product-proposals/${id}/withdraw`, {}, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const back = { href: "/supplier/product-proposals", label: "New products" };
  if (proposal.isPending)
    return (
      <>
        <Title title="Product proposal" back={back} />
        <PageSkeleton />
      </>
    );
  if (proposal.isError)
    return (
      <>
        <Title title="Product proposal" back={back} />
        <ErrorState error={proposal.error} onRetry={() => void proposal.refetch()} />
      </>
    );
  const data = proposal.data;
  return (
    <>
      <Title title={data.name} back={back} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm">{data.number}</span>
        <StatusBadge shown={PROPOSAL_STATUS[data.status]} />
        {data.status === "submitted" ? (
          <Button variant="outline" size="sm" onClick={() => setWithdrawing(true)}>
            <Undo2 aria-hidden />
            Withdraw
          </Button>
        ) : null}
      </div>
      {data.decisionNote ? (
        <p className="text-sm">
          <span className="text-muted-foreground">The shop says:</span> {data.decisionNote}
        </p>
      ) : null}
      {data.variant ? (
        <p className="text-sm">
          Listed as <span className="font-medium">{data.variant.name}</span>{" "}
          <span className="font-mono text-muted-foreground">({data.variant.sku})</span>; it is now
          one of your products.
        </p>
      ) : null}
      <ProposalFacts proposal={data} />
      <ProposalPhotos
        proposal={data}
        src={(fileId) => `/api/v1/supplier-portal/product-proposals/${data.id}/images/${fileId}`}
      />
      <ConfirmDialog
        open={withdrawing}
        onOpenChange={setWithdrawing}
        title={`Withdraw ${data.number}?`}
        description="The shop stops reviewing it. You can send a new proposal later."
        confirmLabel="Withdraw"
        destructive
        pending={withdraw.isPending}
        onConfirm={() =>
          withdraw.mutate(undefined, {
            onSuccess: () => {
              toast.success("Proposal withdrawn");
              setWithdrawing(false);
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          })
        }
      />
    </>
  );
}

export function ProposalFacts({ proposal }: { proposal: ProductProposalDto }) {
  return (
    <>
      <Facts
        rows={[
          ["Brand", proposal.brand ?? "—"],
          ["Pack", proposal.packDescription],
          [
            "Barcode",
            <span key="b" className="font-mono">
              {proposal.barcode ?? "—"}
            </span>,
          ],
          [
            "Supplier's code",
            <span key="s" className="font-mono">
              {proposal.supplierSku ?? "—"}
            </span>,
          ],
          ["Cost", <Money key="c" value={paisa(proposal.proposedCostPaisa)} />],
          [
            "MRP",
            proposal.proposedMrpPaisa === null ? (
              "—"
            ) : (
              <Money key="m" value={paisa(proposal.proposedMrpPaisa)} />
            ),
          ],
          [
            "Shelf life",
            proposal.shelfLifeDays === null ? "Does not expire" : `${proposal.shelfLifeDays} days`,
          ],
          ["Where it belongs", proposal.categoryHint ?? "—"],
          ["Sent", formatDate(proposal.createdAt.slice(0, 10))],
        ]}
      />
      {proposal.description ? (
        <p className="text-sm break-words whitespace-pre-line">{proposal.description}</p>
      ) : null}
    </>
  );
}

export function ProposalPhotos({
  proposal,
  src,
}: {
  proposal: ProductProposalDto;
  src: (fileId: string) => string;
}) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="proposal-photos-title">
      <h2 id="proposal-photos-title" className="font-semibold">
        Photos
      </h2>
      {proposal.imageFileIds.length === 0 ? (
        <p className="text-sm text-muted-foreground">No photos were sent.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {proposal.imageFileIds.map((fileId, index) => (
            <li key={fileId}>
              <a href={src(fileId)} target="_blank" rel="noreferrer" className="block">
                {/* Served by the API behind the session; next/image cannot fetch it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src(fileId)}
                  alt={`${proposal.name}, photo ${index + 1}`}
                  className="aspect-square w-full rounded-lg border object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// SUP-17 ------------------------------------------------------------------------------------------

/** SUP-17: the cost changes the supplier has proposed, and the shop's answer. */
export function PortalCostProposals() {
  const lists = useQuery({
    queryKey: [...portalKeys.all, "price-lists"],
    queryFn: () => api.get<PortalPriceListDto[]>("/supplier-portal/price-lists", NO_BRANCH),
  });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Title
          title="Cost changes"
          description="Propose new costs for your products from a date. The shop's buyers approve them before they apply to orders."
        />
        <Button asChild>
          <Link href="/supplier/cost-proposals/new">
            <Plus aria-hidden />
            Propose new costs
          </Link>
        </Button>
      </div>
      {lists.isPending ? (
        <PageSkeleton rows={3} />
      ) : lists.isError ? (
        <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />
      ) : lists.data.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="No cost lists"
          description="Cost lists you propose, and those the shop agreed with you, appear here."
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Cost lists">
          {lists.data.map((list) => (
            <li key={list.id}>
              <Link
                href={`/supplier/cost-proposals/${list.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex flex-col">
                  <span className="font-medium">From {formatDate(list.effectiveFrom)}</span>
                  <span className="text-sm text-muted-foreground">
                    {list.lines.length} product{list.lines.length === 1 ? "" : "s"} ·{" "}
                    {list.proposedBySupplier ? "proposed by you" : "set by the shop"}
                  </span>
                </span>
                <StatusBadge shown={PRICE_LIST_STATUS[list.status]} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** SUP-17: one cost list, each product's new cost against the one in force before. */
export function PortalCostProposalPage({ id }: { id: string }) {
  const list = usePortalDocument<PortalPriceListDto>("price-lists", id);
  const back = { href: "/supplier/cost-proposals", label: "Cost changes" };
  if (list.isPending || list.isError)
    return (
      <>
        <Title title="Cost list" back={back} />
        {list.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        )}
      </>
    );
  const data = list.data;
  return (
    <>
      <Title title={`Costs from ${formatDate(data.effectiveFrom)}`} back={back} />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge shown={PRICE_LIST_STATUS[data.status]} />
        <span className="text-sm text-muted-foreground">
          {data.proposedBySupplier ? "Proposed by you" : "Set by the shop"} ·{" "}
          {formatDate(data.createdAt.slice(0, 10))}
        </span>
      </div>
      {data.note ? (
        <p className="text-sm">
          <span className="text-muted-foreground">Your note:</span> {data.note}
        </p>
      ) : null}
      {data.decisionNote ? (
        <p className="text-sm">
          <span className="text-muted-foreground">The shop says:</span> {data.decisionNote}
        </p>
      ) : null}
      <CostLines lines={data.lines} />
    </>
  );
}

export function CostLines({ lines }: { lines: PortalPriceListDto["lines"] }) {
  const change = (line: PortalPriceListDto["lines"][number]) => {
    const value = costChange(line.costPaisa, line.previousCostPaisa);
    if (value === null) return <span className="text-muted-foreground">New</span>;
    if (value === 0) return <span className="text-muted-foreground">No change</span>;
    return (
      <span className={value > 0 ? "text-destructive-strong" : "text-success-strong"}>
        {value > 0 ? "+" : "−"}
        <Money value={paisa(Math.abs(value))} />
      </span>
    );
  };
  return (
    <>
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Costs</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">
                Product
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Cost before
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                New cost
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.sku} className="border-b last:border-0">
                <td className="px-4 py-2">
                  <span className="flex flex-col">
                    <span>{line.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
                  </span>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {line.previousCostPaisa === null ? (
                    "—"
                  ) : (
                    <Money value={paisa(line.previousCostPaisa)} />
                  )}
                </td>
                <td className="px-4 py-2 text-right font-medium tabular-nums">
                  <Money value={paisa(line.costPaisa)} />
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{change(line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden" aria-label="Costs">
        {lines.map((line) => (
          <li key={line.sku} className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-sm">
            <span className="font-medium break-words">{line.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
            <span className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                {line.previousCostPaisa === null ? (
                  "New"
                ) : (
                  <Money value={paisa(line.previousCostPaisa)} />
                )}{" "}
                → <Money value={paisa(line.costPaisa)} className="font-medium" />
              </span>
              {change(line)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// SUP-16 ------------------------------------------------------------------------------------------

/** SUP-16: the supplier's delivery appointments at the shop's receiving docks. */
export function PortalDeliverySlots() {
  const can = usePortalCan();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<DockAppointmentDto | null>(null);
  const query = usePortalList<DockAppointmentDto>("dock-appointments", { page });
  const cancel = useMutation({
    mutationFn: ({ appointment, reason }: { appointment: DockAppointmentDto; reason: string }) =>
      api.post(
        `/supplier-portal/dock-appointments/${appointment.id}/cancel`,
        { reason },
        NO_BRANCH,
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const when = (row: DockAppointmentDto) =>
    `${formatDate(row.date)}, ${row.startTime}–${row.endTime}`;
  const cancelButton = (row: DockAppointmentDto) =>
    row.status === "booked" && can("supplier_portal.asn") ? (
      <Button
        variant="outline"
        size="sm"
        onClick={() => setCancelling(row)}
        aria-label={`Cancel ${row.number}`}
      >
        <X aria-hidden />
        Cancel
      </Button>
    ) : null;
  return (
    <>
      <Title
        title="Delivery slots"
        description="Book a time at the shop's receiving dock so your vehicle is unloaded without waiting. Come within your slot; tell the shop if you cannot."
      />
      {can("supplier_portal.asn") ? <PortalBookSlot /> : null}
      <PortalList
        caption="Your delivery appointments"
        query={query}
        page={page}
        onPage={setPage}
        href={() => null}
        columns={[
          {
            header: "Appointment",
            cell: (row) => <span className="font-mono">{row.number}</span>,
          },
          { header: "When", cell: when },
          { header: "Branch", cell: (row) => row.branch.name },
          {
            header: "For",
            cell: (row) => row.asn?.number ?? row.purchaseOrder?.number ?? "—",
          },
          { header: "Vehicle", cell: (row) => row.vehicleNo ?? "—" },
          { header: "Status", cell: (row) => <StatusBadge shown={DOCK_STATUS[row.status]} /> },
          { header: "Action", cell: cancelButton },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <StatusBadge shown={DOCK_STATUS[row.status]} />
            </div>
            <span className="text-sm">{when(row)}</span>
            <span className="text-sm text-muted-foreground">
              {row.branch.name}
              {row.vehicleNo ? ` · ${row.vehicleNo}` : ""}
              {row.asn ? ` · ${row.asn.number}` : ""}
            </span>
            {row.cancelReason ? (
              <span className="text-sm text-muted-foreground">Cancelled: {row.cancelReason}</span>
            ) : null}
            <span className="self-start">{cancelButton(row)}</span>
          </>
        )}
        empty={{
          icon: CalendarClock,
          title: "No appointments",
          description: "Book a slot before you send a vehicle to the shop.",
        }}
      />
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => (open ? undefined : setCancelling(null))}
        title={`Cancel ${cancelling?.number ?? "the appointment"}?`}
        description="The slot is freed for others. Say why, so the receiving team can plan."
        confirmLabel="Cancel appointment"
        destructive
        requireReason
        pending={cancel.isPending}
        onConfirm={(reason) => {
          if (!cancelling) return;
          cancel.mutate(
            { appointment: cancelling, reason },
            {
              onSuccess: () => {
                toast.success(`${cancelling.number} cancelled`);
                setCancelling(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </>
  );
}

/** SUP-16: book a slot at one of the shop's branches that take bookings. */
function PortalBookSlot() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const branches = useQuery({
    queryKey: [...portalKeys.all, "dock-branches"],
    queryFn: () => api.get<DockBranchDto[]>("/supplier-portal/dock-branches", NO_BRANCH),
  });
  if (branches.isPending) return <PageSkeleton rows={1} />;
  if (branches.isError)
    return <ErrorState error={branches.error} onRetry={() => void branches.refetch()} />;
  if (branches.data.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        None of the shop&apos;s branches takes delivery bookings at the moment.
      </p>
    );
  return (
    <>
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-4 text-sm">
        <ul className="flex flex-col gap-1" aria-label="Docks taking bookings">
          {branches.data.map((branch) => {
            const closed = closedDaysText(branch.closedWeekdays);
            return (
              <li key={branch.id}>
                <span className="font-medium">{branch.name}</span>{" "}
                <span className="text-muted-foreground">
                  {branch.opensAt}–{branch.closesAt}, {branch.slotMinutes}-minute slots
                  {closed ? ` · ${closed}` : ""} · up to {branch.bookAheadDays} days ahead
                </span>
              </li>
            );
          })}
        </ul>
        <Button className="self-start" onClick={() => setOpen(true)}>
          <CalendarPlus aria-hidden />
          Book a slot
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          {open ? (
            <PortalBookingForm
              branches={branches.data}
              onDone={() => {
                setOpen(false);
                void queryClient.invalidateQueries({ queryKey: portalKeys.all });
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PortalBookingForm({
  branches,
  onDone,
}: {
  branches: readonly DockBranchDto[];
  onDone: () => void;
}) {
  const [branchId, setBranchId] = useState(branches.length === 1 ? (branches[0]?.id ?? "") : "");
  const branch = branches.find((entry) => entry.id === branchId) ?? null;
  const asns = useQuery({
    queryKey: [...portalKeys.all, "open-asns"],
    queryFn: () =>
      api.list<AsnDto>("/supplier-portal/asns", {
        ...NO_BRANCH,
        query: { status: "submitted", pageSize: 100 },
      }),
  });
  return (
    <DockBookingForm
      key={branchId}
      title="Book a delivery slot"
      description="Choose the branch and a time its dock has room. Come within your slot."
      branch={branch}
      bookAheadDays={branch?.bookAheadDays ?? 14}
      ready={branch !== null}
      loadSlots={(id, date) =>
        api.get<DockSlot[]>("/supplier-portal/dock-slots", {
          ...NO_BRANCH,
          query: { branchId: id, date },
        })
      }
      before={
        <Field id="dock-branch" label="Branch" required>
          <SelectControl
            id="dock-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Choose the branch"
            options={branches.map((entry) => ({
              value: entry.id,
              label: `${entry.code} · ${entry.name}`,
            }))}
          />
        </Field>
      }
      asns={(asns.data?.data ?? [])
        .filter((asn) => asn.branch.id === branchId)
        .map((asn) => ({
          id: asn.id,
          label: `${asn.number}${asn.purchaseOrder.number ? ` · ${asn.purchaseOrder.number}` : ""}`,
        }))}
      submit={async (body) => {
        const created = await api.post<DockAppointmentDto>(
          "/supplier-portal/dock-appointments",
          body,
          NO_BRANCH,
        );
        toast.success(`${created.number} booked`);
        return created;
      }}
      onDone={onDone}
    />
  );
}

/** SUP-17: propose new costs for some of the supplier's products from a date. */
export function PortalCostProposalNew() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const [effectiveFrom, setEffectiveFrom] = useState(() => addDays(businessDateOf(new Date()), 1));
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [costs, setCosts] = useState<Record<string, Paisa | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const catalog = useQuery({
    queryKey: [...portalKeys.all, "catalog"],
    queryFn: () => api.get<PortalCatalogItemDto[]>("/supplier-portal/catalog", NO_BRANCH),
  });
  const send = useMutation({
    mutationFn: (body: unknown) =>
      api.post<PortalPriceListDto>("/supplier-portal/price-lists", body, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const back = { href: "/supplier/cost-proposals", label: "Cost changes" };
  const today = businessDateOf(new Date());
  const items = catalog.data ?? [];
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? items.filter((item) =>
        [item.name, item.productName, item.sku, item.supplierSku ?? ""].some((text) =>
          text.toLowerCase().includes(needle),
        ),
      )
    : items;
  const lines = items
    .map((item) => ({ item, cost: costs[item.variantId] ?? null }))
    .filter((entry): entry is { item: PortalCatalogItemDto; cost: Paisa } => entry.cost !== null);
  const changeOf = (item: PortalCatalogItemDto) => {
    const cost = costs[item.variantId] ?? null;
    if (cost === null) return null;
    const value = costChange(cost, item.currentCostPaisa);
    if (value === null) return <span className="text-muted-foreground">New</span>;
    if (value === 0) return <span className="text-muted-foreground">No change</span>;
    return (
      <span className={value > 0 ? "text-destructive-strong" : "text-success-strong"}>
        {value > 0 ? "+" : "−"}
        <Money value={paisa(Math.abs(value))} />
      </span>
    );
  };
  const costInput = (item: PortalCatalogItemDto) => (
    <MoneyInput
      {...describedBy(`cost-${item.variantId}`, errors[item.variantId])}
      aria-label={`New cost of ${item.name}`}
      value={costs[item.variantId] ?? null}
      onChange={(value) => {
        setCosts((current) => ({ ...current, [item.variantId]: value }));
        setErrors((current) => ({ ...current, [item.variantId]: "", form: "" }));
      }}
      onInputError={(message) =>
        setErrors((current) => ({ ...current, [item.variantId]: message ?? "" }))
      }
    />
  );
  return (
    <>
      <Title
        title="Propose new costs"
        description="Enter a new cost only for the products whose cost changes. The shop's buyers approve the list before it applies to orders from the date you choose."
        back={back}
      />
      {catalog.isPending ? (
        <PageSkeleton rows={4} />
      ) : catalog.isError ? (
        <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="No products yet"
          description="The shop has not listed any of your products. Propose a new product first."
        />
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (effectiveFrom < today)
              return setErrors({ effectiveFrom: "Choose today or a later date" });
            if (lines.length === 0)
              return setErrors({ form: "Enter a new cost for at least one product" });
            if (Object.values(errors).some(Boolean)) return;
            send.mutate(
              {
                id,
                effectiveFrom,
                note: note.trim() || null,
                lines: lines.map((line) => ({
                  variantId: line.item.variantId,
                  costPaisa: line.cost,
                })),
              },
              {
                onSuccess: (created) => {
                  toast.success("Costs sent to the shop");
                  router.push(`/supplier/cost-proposals/${created.id}`);
                },
                onError: (failure) => {
                  const fields: Record<string, string> = {};
                  if (failure instanceof ApiError)
                    for (const issue of failure.fieldErrors) {
                      const match = /^lines\.(\d+)/.exec(issue.path);
                      const line = match ? lines[Number(match[1])] : undefined;
                      if (line) fields[line.item.variantId] = issue.message;
                      else if (issue.path === "effectiveFrom") fields.effectiveFrom = issue.message;
                    }
                  setErrors(
                    Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                  );
                },
              },
            );
          }}
        >
          <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
            <Field
              id="cost-from"
              label="New costs from"
              required
              error={errors.effectiveFrom || undefined}
            >
              <Input
                {...describedBy("cost-from", errors.effectiveFrom || undefined)}
                type="date"
                value={effectiveFrom}
                min={today}
                onChange={(event) => {
                  setEffectiveFrom(event.target.value);
                  setErrors((current) => ({ ...current, effectiveFrom: "" }));
                }}
              />
            </Field>
            <Field id="cost-note" label="Why the costs change" hint="Optional; the buyer sees it">
              <Input
                id="cost-note"
                value={note}
                maxLength={500}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field id="cost-search" label="Find a product" className="w-full sm:w-80">
              <Input
                id="cost-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Field>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {lines.length} product{lines.length === 1 ? "" : "s"} with a new cost
            </p>
          </div>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Your products</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Cost now
                  </th>
                  <th scope="col" className="w-44 px-4 py-2 font-medium">
                    New cost
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={item.variantId} className="border-b last:border-0">
                    <td className="px-4 py-2">
                      <span className="flex flex-col">
                        <span>{item.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {item.sku}
                          {item.supplierSku ? ` · ${item.supplierSku}` : ""}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {item.currentCostPaisa === null ? (
                        "—"
                      ) : (
                        <Money value={paisa(item.currentCostPaisa)} />
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {costInput(item)}
                      {errors[item.variantId] ? (
                        <p
                          id={`cost-${item.variantId}-error`}
                          className="mt-1 text-xs text-destructive-strong"
                        >
                          {errors[item.variantId]}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{changeOf(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col gap-2 md:hidden" aria-label="Your products">
            {shown.map((item) => (
              <li
                key={item.variantId}
                className="flex flex-col gap-2 rounded-lg border bg-card p-4 text-sm"
              >
                <span className="flex flex-col">
                  <span className="font-medium break-words">{item.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                </span>
                <span className="text-muted-foreground">
                  Cost now:{" "}
                  {item.currentCostPaisa === null ? (
                    "—"
                  ) : (
                    <Money value={paisa(item.currentCostPaisa)} />
                  )}
                </span>
                {costInput(item)}
                {errors[item.variantId] ? (
                  <p
                    id={`cost-${item.variantId}-error`}
                    className="text-xs text-destructive-strong"
                  >
                    {errors[item.variantId]}
                  </p>
                ) : null}
                {changeOf(item)}
              </li>
            ))}
          </ul>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No product matches the search.</p>
          ) : null}
          {errors.form ? <FormError message={errors.form} /> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" asChild>
              <Link href="/supplier/cost-proposals">Cancel</Link>
            </Button>
            <Button type="submit" disabled={send.isPending}>
              <Send aria-hidden />
              Send to the shop
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
