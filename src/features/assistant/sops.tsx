"use client";

import {
  SOP_STATUS_LABELS,
  SOP_STATUSES,
  type SopDocumentDto,
  type SopStatus,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Archive, BookOpen, Pencil, Plus, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MultiPick } from "@/features/analytics/multi-pick";
import { useSession } from "@/features/auth/session";
import { useAllRoles } from "@/features/settings/api";
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { sopKeys, useSop, useSopMutation } from "./api";
import {
  canArchiveSop,
  canEditSop,
  canPublishSop,
  emptySop,
  formOfSop,
  SOP_BODY_LIMIT,
  SOP_STATUS_TONES,
  sopBody,
  sopBranchText,
  sopHref,
  sopPatch,
  sopProblems,
  sopAudienceText,
  sopRolesText,
  SOPS,
  type SopForm,
  type SopProblems,
} from "./model";

/** AIA-01 (D-226): the shop's standard operating procedures, which the assistant answers from. */

export function SopStatusBadge({ status }: { status: SopStatus }) {
  return <Badge tone={SOP_STATUS_TONES[status]}>{SOP_STATUS_LABELS[status]}</Badge>;
}

const CATEGORY_SAMPLE = 100;
const TITLE_MAX = 200;
const CATEGORY_MAX = 60;
const BODY_ROWS = 18;

/** The categories in use, for the filter and the editor's suggestions. */
function useSopCategories() {
  return useQuery({
    queryKey: sopKeys.list({ categories: true }),
    queryFn: async () => {
      const page = await api.list<SopDocumentDto>("/sops", {
        query: { pageSize: CATEGORY_SAMPLE, sort: "title" },
      });
      const names = page.data
        .map((sop) => sop.category)
        .filter((category): category is string => category !== null);
      return [...new Set(names)].sort((a, b) => a.localeCompare(b));
    },
  });
}

const columns: ColumnDef<SopDocumentDto>[] = [
  {
    id: "title",
    header: "Document",
    cell: ({ row }) => (
      <span className="flex min-w-48 flex-col">
        <Link
          href={sopHref(row.original.id)}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.title}
        </Link>
        {row.original.category ? (
          <span className="text-sm text-muted-foreground">{row.original.category}</span>
        ) : null}
      </span>
    ),
    meta: {
      label: "Document",
      sortField: "title",
      csv: (sop) => (sop.category ? `${sop.title} (${sop.category})` : sop.title),
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => sopBranchText(row.original),
    meta: { label: "Branch", csv: sopBranchText },
  },
  {
    id: "roles",
    header: "For",
    cell: ({ row }) => <span className="text-sm">{sopRolesText(row.original)}</span>,
    meta: { label: "For", lowPriority: true, csv: sopRolesText },
  },
  {
    id: "version",
    header: "Version",
    cell: ({ row }) => <span className="tabular-nums">{row.original.version}</span>,
    meta: { label: "Version", lowPriority: true, csv: (sop) => String(sop.version) },
  },
  {
    id: "updatedAt",
    header: "Changed",
    cell: ({ row }) => (
      <time dateTime={row.original.updatedAt} className="text-sm">
        {formatDate(row.original.updatedAt)}
      </time>
    ),
    meta: { label: "Changed", sortField: "updatedAt", csv: (sop) => formatDate(sop.updatedAt) },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <SopStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (sop) => SOP_STATUS_LABELS[sop.status] },
  },
];

function emptyText(filtered: boolean, manage: boolean): string {
  if (filtered) return "Try another category, branch or status, or clear the search.";
  if (manage)
    return "Write down how things are done, e.g. opening the shop or closing the till. Publish a document to let staff and the assistant use it.";
  return "Nothing has been published for your branch and role yet.";
}

export function SopLibrary() {
  const router = useRouter();
  const { me, can } = useSession();
  const manage = can("sop.manage");
  const categories = useSopCategories();
  const screen = useListScreen<SopDocumentDto>({
    screen: "assistant.sops",
    path: "/sops",
    queryKey: (query) => sopKeys.list(query),
    sort: "title",
    filters: { status: "", branchId: "", category: "" },
  });
  const { state, update } = screen;
  const chosenCategory = state.filters.category ?? "";
  const categoryOptions = [
    ...new Set([...(categories.data ?? []), ...(chosenCategory ? [chosenCategory] : [])]),
  ].map((value) => ({ value, label: value }));
  const add = manage ? (
    <Button asChild>
      <Link href={`${SOPS}/new`}>
        <Plus aria-hidden />
        New document
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="SOP library"
        description={
          manage
            ? "How things are done in the shop. Staff read published documents meant for their branch and role, and the assistant answers from them. Drafts are seen only by those who keep the library."
            : "How things are done in the shop: the published documents for your branch and role. The assistant answers from these."
        }
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(sop) => sop.id}
        onOpen={(sop) => router.push(sopHref(sop.id))}
        caption="SOP documents"
        exportName="sop-documents"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search titles and text",
            }}
            filters={[
              ...(manage
                ? [
                    {
                      key: "status",
                      label: "Status",
                      value: state.filters.status ?? "",
                      options: [
                        ...SOP_STATUSES.map((value) => ({
                          value,
                          label: SOP_STATUS_LABELS[value],
                        })),
                        { value: "", label: "Any status" },
                      ],
                      onChange: (status: string) => update({ status }),
                    },
                  ]
                : []),
              {
                key: "category",
                label: "Category",
                value: chosenCategory,
                options: [...categoryOptions, { value: "", label: "Any category" }],
                onChange: (category) => update({ category }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  { value: "", label: "Any branch" },
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(sop) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{sop.title}</span>
              <SopStatusBadge status={sop.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {[sop.category, sopBranchText(sop), `version ${String(sop.version)}`]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="text-sm text-muted-foreground">For {sopRolesText(sop)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={BookOpen}
            title={screen.filtered ? "No documents match" : "No SOP documents yet"}
            description={emptyText(screen.filtered, manage)}
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// The document ------------------------------------------------------------------------------------

type Pending = "publish" | "archive" | null;

function SopDocument({ sop }: { sop: SopDocumentDto }) {
  const { can } = useSession();
  const manage = can("sop.manage");
  const change = useSopMutation();
  const [confirm, setConfirm] = useState<Pending>(null);
  const run = (action: "publish" | "archive") =>
    change.mutate(
      { method: "post", path: `/sops/${sop.id}/${action}` },
      {
        onSuccess: () => {
          setConfirm(null);
          toast.success(action === "publish" ? "Published" : "Archived");
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const edit =
    manage && canEditSop(sop) ? (
      <Button asChild>
        <Link href={`${sopHref(sop.id)}/edit`}>
          <Pencil aria-hidden />
          Edit
        </Link>
      </Button>
    ) : undefined;
  return (
    <>
      <DocumentPage
        title={sop.title}
        breadcrumbs={[{ label: "SOP library", href: SOPS }, { label: sop.title }]}
        status={<SopStatusBadge status={sop.status} />}
        facts={[
          { label: "Version", value: `Version ${String(sop.version)}` },
          ...(sop.category ? [{ label: "Category", value: sop.category }] : []),
          { label: "Branch", value: sopBranchText(sop) },
        ]}
        primaryAction={edit}
        actions={[
          ...(manage && canPublishSop(sop)
            ? [{ label: "Publish", icon: Send, onSelect: () => setConfirm("publish") }]
            : []),
          ...(manage && canArchiveSop(sop)
            ? [
                {
                  label: "Archive",
                  icon: Archive,
                  destructive: true,
                  onSelect: () => setConfirm("archive"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "document",
            label: "Document",
            content: (
              <Card>
                <CardContent className="pt-6">
                  <div className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">
                    {sop.body}
                  </div>
                </CardContent>
              </Card>
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <Card>
                <CardContent className="pt-6">
                  <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
                    <dt className="text-muted-foreground">For</dt>
                    <dd>{sopRolesText(sop)}</dd>
                    <dt className="text-muted-foreground">Branch</dt>
                    <dd>{sopBranchText(sop)}</dd>
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>
                      <SopStatusBadge status={sop.status} />
                    </dd>
                    <dt className="text-muted-foreground">Published</dt>
                    <dd>{sop.publishedAt ? formatDateTime(sop.publishedAt) : "Not yet"}</dd>
                    <dt className="text-muted-foreground">Written by</dt>
                    <dd>
                      {sop.createdBy?.name ?? "Unknown"} · {formatDateTime(sop.createdAt)}
                    </dd>
                    <dt className="text-muted-foreground">Last changed by</dt>
                    <dd>
                      {sop.updatedBy?.name ?? "Unknown"} · {formatDateTime(sop.updatedAt)}
                    </dd>
                  </dl>
                </CardContent>
              </Card>
            ),
          },
        ]}
        timeline={{ entityType: "sop_document", entityId: sop.id }}
      />
      <ConfirmDialog
        open={confirm === "publish"}
        onOpenChange={(open) => setConfirm(open ? "publish" : null)}
        title="Publish this document?"
        description={`${sopAudienceText(sop)} can read it, and the assistant answers from it straight away. You can still change it later.`}
        confirmLabel="Publish"
        pending={change.isPending}
        onConfirm={() => run("publish")}
      />
      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(open) => setConfirm(open ? "archive" : null)}
        title="Archive this document?"
        description="Staff stop seeing it and the assistant stops answering from it. An archived document cannot be changed or published again; write a new one instead."
        confirmLabel="Archive"
        destructive
        pending={change.isPending}
        onConfirm={() => run("archive")}
      />
    </>
  );
}

export function SopPage({ id }: { id: string }) {
  const sop = useSop(id);
  if (sop.isPending) return <PageSkeleton />;
  if (sop.isError) return <ErrorState error={sop.error} onRetry={() => sop.refetch()} />;
  return <SopDocument sop={sop.data} />;
}

// The editor --------------------------------------------------------------------------------------

function saveError(error: unknown): string {
  return isStale(error)
    ? "Someone changed this document meanwhile. Reload the page to see their changes."
    : errorMessage(error);
}

function SopEditor({ sop }: { sop?: SopDocumentDto }) {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const save = useSopMutation();
  const roles = useAllRoles();
  const categories = useSopCategories();
  const [form, setForm] = useState<SopForm>(() =>
    sop ? formOfSop(sop) : { ...emptySop(), branchId: me.isOwner ? "" : (activeBranch?.id ?? "") },
  );
  const [touched, setTouched] = useState(false);
  const [problems, setProblems] = useState<SopProblems & Record<string, string | undefined>>({});
  const set = (change: Partial<SopForm>) => {
    setForm((current) => ({ ...current, ...change }));
    setTouched(true);
  };
  const back = sop ? sopHref(sop.id) : SOPS;
  const roleOptions = (roles.data?.data ?? [])
    .filter(
      (role) => role.audience === "staff" && (role.isActive || form.roleIds.includes(role.id)),
    )
    .map((role) => ({ value: role.id, label: role.name }));
  const branchOptions = me.branches.map((branch) => ({ value: branch.id, label: branch.name }));
  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        const found = sopProblems(form);
        setProblems(found);
        if (Object.keys(found).length > 0) return;
        const body = sop ? sopPatch(form, sop) : sopBody(form);
        if (!body) {
          router.push(back);
          return;
        }
        save.mutate(
          sop
            ? { method: "patch", path: `/sops/${sop.id}`, body }
            : { method: "post", path: "/sops", body },
          {
            onSuccess: (saved) => {
              setTouched(false);
              toast.success(sop ? `Saved as version ${String(saved.version)}` : "Draft saved");
              router.push(sopHref(saved.id));
            },
            onError: (error) => setProblems(fieldErrorsOf(error)),
          },
        );
      }}
      dirty={touched && !save.isSuccess}
      pending={save.isPending}
      submitLabel={sop ? "Save changes" : "Save as draft"}
      onCancel={() => router.push(back)}
      error={<FormError message={save.isError ? saveError(save.error) : null} />}
    >
      <FormSection
        title="Document"
        description={
          sop?.status === "published"
            ? `This document is published. Saving makes it version ${String(sop.version + 1)}, which staff and the assistant read at once.`
            : "Saved as a draft. Publish it from its page when it is ready."
        }
      >
        <Field id="sop-title" label="Title" required error={problems.title}>
          <Input
            id="sop-title"
            value={form.title}
            maxLength={TITLE_MAX}
            placeholder="e.g. Closing the till at night"
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        <Field
          id="sop-category"
          label="Category"
          hint="A heading to group documents, e.g. Cash or Opening and closing."
          error={problems.category}
        >
          <Input
            id="sop-category"
            value={form.category}
            maxLength={CATEGORY_MAX}
            list="sop-category-options"
            onChange={(event) => set({ category: event.target.value })}
          />
          <datalist id="sop-category-options">
            {(categories.data ?? []).map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </Field>
      </FormSection>

      <FormSection title="Who it is for">
        <Field
          id="sop-branch"
          label="Branch"
          hint="Only someone who sees every branch may choose Every branch."
          error={problems.branchId}
        >
          <SelectControl
            id="sop-branch"
            value={form.branchId}
            onChange={(branchId) => set({ branchId })}
            options={branchOptions}
            placeholder="Every branch"
            noneLabel="Every branch"
            invalid={Boolean(problems.branchId)}
          />
        </Field>
        <Field
          id="sop-roles"
          label="Staff roles"
          hint="None ticked: every staff role."
          error={problems.roleIds ?? (roles.isError ? errorMessage(roles.error) : undefined)}
        >
          <MultiPick
            id="sop-roles"
            label="Staff roles"
            noun={{ one: "role", many: "roles" }}
            options={roleOptions}
            value={form.roleIds}
            loading={roles.isPending}
            onChange={(roleIds) => set({ roleIds })}
          />
        </Field>
      </FormSection>

      <FormSection
        title="The procedure"
        description="Plain text. Short numbered steps work best; the assistant quotes them."
      >
        <Field
          id="sop-body"
          label="Text"
          required
          hint={`${form.body.length.toLocaleString("en-US")} of ${SOP_BODY_LIMIT.toLocaleString("en-US")} characters`}
          error={problems.body}
          className="md:col-span-2"
        >
          <Textarea
            id="sop-body"
            rows={BODY_ROWS}
            value={form.body}
            maxLength={SOP_BODY_LIMIT}
            placeholder={"1. Count the notes in the drawer.\n2. Write the total on the slip."}
            onChange={(event) => set({ body: event.target.value })}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

export function NewSop() {
  return (
    <>
      <PageHeader
        title="New SOP document"
        breadcrumbs={[{ label: "SOP library", href: SOPS }, { label: "New document" }]}
      />
      <SopEditor />
    </>
  );
}

export function EditSop({ id }: { id: string }) {
  const sop = useSop(id);
  if (sop.isPending) return <PageSkeleton />;
  if (sop.isError) return <ErrorState error={sop.error} onRetry={() => sop.refetch()} />;
  if (!canEditSop(sop.data)) {
    return (
      <EmptyState
        icon={Archive}
        title="This document is archived"
        description="An archived document cannot change. Write a new one instead."
        action={
          <Button asChild variant="outline">
            <Link href={sopHref(id)}>Back to the document</Link>
          </Button>
        }
      />
    );
  }
  return (
    <>
      <PageHeader
        title={`Edit ${sop.data.title}`}
        breadcrumbs={[
          { label: "SOP library", href: SOPS },
          { label: sop.data.title, href: sopHref(id) },
          { label: "Edit" },
        ]}
      />
      <SopEditor sop={sop.data} />
    </>
  );
}
