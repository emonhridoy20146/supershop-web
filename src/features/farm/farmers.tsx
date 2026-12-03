"use client";

import {
  formatBdPhone,
  isBdMobile,
  MFS_PROVIDER_LABELS,
  MFS_PROVIDERS,
  normalizeBdPhone,
  paisa,
  uuidv7,
  type FarmCollectionDto,
  type FarmerDto,
  type MfsProvider,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Sprout, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { collectionRoute, farmerRoute, farmKeys, useFarmer, useFarmMutation } from "./api";

function walletText(wallet: FarmerDto["wallet"]): string {
  return wallet ? `${MFS_PROVIDER_LABELS[wallet.provider]} ${formatBdPhone(wallet.number)}` : "—";
}

const columns: ColumnDef<FarmerDto>[] = [
  {
    id: "name",
    header: "Farmer",
    cell: ({ row }) => (
      <span className="flex min-w-36 flex-col">
        <Link href={farmerRoute(row.original.id)} className="font-medium hover:underline">
          {row.original.name}
        </Link>
        <span className="font-mono text-xs text-muted-foreground">{row.original.code}</span>
      </span>
    ),
    meta: { label: "Farmer", sortField: "name", csv: (farmer) => farmer.name },
  },
  {
    id: "phone",
    header: "Mobile",
    cell: ({ row }) => (row.original.phone ? formatBdPhone(row.original.phone) : "—"),
    meta: { label: "Mobile", csv: (farmer) => farmer.phone ?? "" },
  },
  {
    id: "wallet",
    header: "Paid to",
    cell: ({ row }) => walletText(row.original.wallet),
    meta: { label: "Paid to", lowPriority: true, csv: (farmer) => walletText(farmer.wallet) },
  },
  {
    id: "address",
    header: "Address",
    cell: ({ row }) => (
      <span className="line-clamp-2 min-w-40 text-sm">{row.original.address ?? "—"}</span>
    ),
    meta: { label: "Address", lowPriority: true, csv: (farmer) => farmer.address ?? "" },
  },
  {
    id: "unpaid",
    header: "Unpaid",
    cell: ({ row }) =>
      row.original.unpaidPaisa > 0 ? <Money value={paisa(row.original.unpaidPaisa)} /> : "—",
    meta: { label: "Unpaid", align: "right", csv: (farmer) => farmer.unpaidPaisa / 100 },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) =>
      row.original.isActive ? (
        <Badge tone="success">Active</Badge>
      ) : (
        <Badge tone="neutral">Stopped</Badge>
      ),
    meta: { label: "Status", csv: (farmer) => (farmer.isActive ? "active" : "stopped") },
  },
];

/** PUR-13: farmers who sell produce at the collection centres, onboarded without trade papers. */
export function FarmersList() {
  const router = useRouter();
  const { can } = useSession();
  const [adding, setAdding] = useState(false);
  const screen = useListScreen<FarmerDto>({
    screen: "farm.farmers",
    path: "/farmers",
    queryKey: (query) => farmKeys.farmers(query),
    sort: "name",
  });
  const { state, update } = screen;
  const addButton = can("farm.manage") ? (
    <Button onClick={() => setAdding(true)}>
      <UserPlus aria-hidden />
      Add a farmer
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Farmers"
        description="Growers who sell at the collection centres. A mobile and an address are enough to start; they are paid to their mobile wallet."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(farmer) => farmer.id}
        onOpen={(farmer) => router.push(farmerRoute(farmer.id))}
        caption="Farmers"
        exportName="farmers"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name, code or mobile",
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(farmer) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{farmer.name}</span>
              {farmer.isActive ? null : <Badge tone="neutral">Stopped</Badge>}
            </div>
            <span className="font-mono text-xs text-muted-foreground">{farmer.code}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>{walletText(farmer.wallet)}</span>
              {farmer.unpaidPaisa > 0 ? (
                <span>
                  Unpaid <Money value={paisa(farmer.unpaidPaisa)} className="text-foreground" />
                </span>
              ) : null}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Sprout}
            title={state.q ? "No farmers match" : "No farmers yet"}
            description={
              state.q
                ? "Try another name or mobile number."
                : "Add the growers who bring produce to the collection centres."
            }
            action={state.q ? undefined : addButton}
          />
        }
      />
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg">
          {adding ? (
            <FarmerForm
              onDone={(farmer) => {
                setAdding(false);
                if (farmer) router.push(farmerRoute(farmer.id));
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FarmerForm({ onDone }: { onDone: (farmer: FarmerDto | null) => void }) {
  const mutation = useFarmMutation<FarmerDto>();
  const [id] = useState(uuidv7);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nid, setNid] = useState("");
  const [address, setAddress] = useState("");
  const [provider, setProvider] = useState<MfsProvider>("bkash");
  const [wallet, setWallet] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const mobile = normalizeBdPhone(phone.trim());
        const walletNo = wallet.trim() ? normalizeBdPhone(wallet.trim()) : null;
        if (name.trim() === "") return setProblem("Enter the farmer's name");
        if (!mobile || !isBdMobile(mobile)) return setProblem("Enter the farmer's mobile number");
        if (nid.trim() && !/^(\d{10}|\d{13}|\d{17})$/.test(nid.trim()))
          return setProblem("An NID has 10, 13 or 17 digits");
        if (address.trim() === "") return setProblem("Enter the village, union and upazila");
        if (wallet.trim() && (!walletNo || !isBdMobile(walletNo)))
          return setProblem("Enter the wallet number, or leave it empty to use the mobile");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/farmers",
            body: {
              id,
              name: name.trim(),
              phone: mobile,
              nidNo: nid.trim() || null,
              address: address.trim(),
              mfsProvider: provider,
              ...(walletNo ? { mfsNumber: walletNo } : {}),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (farmer) => {
              toast.success(`${farmer.name} added as ${farmer.code}`);
              onDone(farmer);
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add a farmer</DialogTitle>
        <DialogDescription>
          No trade licence or BIN is needed. Payments go to the mobile wallet given here.
        </DialogDescription>
      </DialogHeader>
      <Field id="farmer-name" label="Name" required>
        <Input
          id="farmer-name"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="farmer-phone" label="Mobile" required hint="e.g. 01712-345678">
          <Input
            id="farmer-phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <Field id="farmer-nid" label="NID number" hint="Optional; 10, 13 or 17 digits">
          <Input
            id="farmer-nid"
            inputMode="numeric"
            value={nid}
            onChange={(event) => setNid(event.target.value)}
          />
        </Field>
      </div>
      <Field id="farmer-address" label="Address" required hint="Village, union and upazila">
        <Textarea
          id="farmer-address"
          rows={2}
          maxLength={300}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="farmer-provider" label="Mobile wallet" required>
          <SelectControl
            id="farmer-provider"
            value={provider}
            onChange={(value) => setProvider(value as MfsProvider)}
            placeholder="Wallet"
            options={MFS_PROVIDERS.map((value) => ({
              value,
              label: MFS_PROVIDER_LABELS[value],
            }))}
          />
        </Field>
        <Field id="farmer-wallet" label="Wallet number" hint="Empty: the mobile above">
          <Input
            id="farmer-wallet"
            type="tel"
            inputMode="tel"
            value={wallet}
            onChange={(event) => setWallet(event.target.value)}
          />
        </Field>
      </div>
      <Field id="farmer-note" label="Note" hint="Optional">
        <Input
          id="farmer-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Adding…" : "Add farmer"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One farmer: wallet, what is unpaid and every collection. */
export function FarmerPage({ id }: { id: string }) {
  const farmer = useFarmer(id);
  const { can } = useSession();
  const collections = useQuery({
    queryKey: farmKeys.collections({ farmerId: id, recent: true }),
    queryFn: () =>
      api.list<FarmCollectionDto>("/farm-collections", {
        query: { farmerId: id, pageSize: 50, sort: "-collectedOn" },
      }),
    enabled: can("farm.collect") || can("farm.payout"),
  });
  const crumbs = [{ label: "Farmers", href: "/purchasing/farm/farmers" }];
  if (farmer.isPending || farmer.isError)
    return (
      <>
        <PageHeader title="Farmer" breadcrumbs={crumbs} />
        {farmer.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={farmer.error} onRetry={() => void farmer.refetch()} />
        )}
      </>
    );
  const data = farmer.data;
  return (
    <DocumentPage
      title={data.name}
      breadcrumbs={[...crumbs, { label: data.code }]}
      status={
        data.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Stopped</Badge>
      }
      facts={[
        { label: "Code", value: <span className="font-mono">{data.code}</span> },
        { label: "Mobile", value: data.phone ? formatBdPhone(data.phone) : "—" },
        { label: "Paid to", value: walletText(data.wallet) },
        { label: "NID", value: data.nidNo ?? "—" },
        { label: "Unpaid", value: <Money value={paisa(data.unpaidPaisa)} /> },
        { label: "Added", value: formatDate(data.createdAt.slice(0, 10)) },
      ]}
      tabs={[
        {
          value: "collections",
          label: "Collections",
          content: (
            <div className="flex flex-col gap-3">
              {data.address ? (
                <p className="text-sm text-muted-foreground">Address: {data.address}</p>
              ) : null}
              {collections.isPending ? (
                <PageSkeleton rows={3} />
              ) : collections.isError ? (
                <ErrorState error={collections.error} onRetry={() => void collections.refetch()} />
              ) : collections.data.data.length === 0 ? (
                <EmptyState
                  icon={Sprout}
                  title="Nothing collected yet"
                  description="Produce received from this farmer appears here."
                />
              ) : (
                <ul
                  className="flex flex-col divide-y rounded-lg border"
                  aria-label="Collections from this farmer"
                >
                  {collections.data.data.map((collection) => (
                    <li key={collection.id}>
                      <Link
                        href={collectionRoute(collection.id)}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-accent"
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="font-medium">
                            {formatDate(collection.collectedOn)} · {collection.branch.code}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {collection.lines.map((line) => line.variant.name).join(", ")}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <Money value={paisa(collection.totalPaisa)} />
                          {collection.paid ? (
                            <Badge tone="success">Paid</Badge>
                          ) : (
                            <Badge tone="warning">Unpaid</Badge>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "supplier", entityId: data.id }}
    />
  );
}
