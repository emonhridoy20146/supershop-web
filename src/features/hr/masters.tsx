"use client";

import { uuidv7, type DepartmentDto, type DesignationDto } from "@supershop/shared";
import { Briefcase, Building, Pencil, Plus, Power, PowerOff } from "lucide-react";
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
import { useSession } from "@/features/auth/session";
import { detailedError } from "@/features/finance/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useDepartments, useDesignations, useHrMutation } from "./api";

type Lookup = (DepartmentDto | DesignationDto) & { readonly grade?: string | null };

interface LookupKind {
  readonly path: "/departments" | "/designations";
  readonly title: string;
  readonly description: string;
  readonly singular: string;
  readonly icon: typeof Building;
  readonly example: string;
  readonly withGrade: boolean;
}

const DEPARTMENTS: LookupKind = {
  path: "/departments",
  title: "Departments",
  description: "Where people work: sales floor, cash, store room, delivery, office.",
  singular: "department",
  icon: Building,
  example: "e.g. Sales floor",
  withGrade: false,
};

const DESIGNATIONS: LookupKind = {
  path: "/designations",
  title: "Designations",
  description: "Job titles with an optional pay grade: cashier, sales associate, store manager.",
  singular: "designation",
  icon: Briefcase,
  example: "e.g. Senior cashier",
  withGrade: true,
};

/** A new department or designation, from a "+" beside its picker (05 §6a). */
export function NewLookupForm({
  kind,
  onDone,
  onSaved,
}: {
  kind: "department" | "designation";
  onDone: () => void;
  onSaved: (created: { id: string; name: string }) => void;
}) {
  return (
    <LookupForm
      kind={kind === "department" ? DEPARTMENTS : DESIGNATIONS}
      row={null}
      onDone={onDone}
      onSaved={onSaved}
    />
  );
}

/** HRM-01: departments employees belong to. */
export function DepartmentsScreen() {
  const [status, setStatus] = useState<"active" | "all">("active");
  return (
    <LookupScreen
      kind={DEPARTMENTS}
      query={useDepartments(status)}
      status={status}
      onStatus={setStatus}
    />
  );
}

/** HRM-01: job titles and grades. */
export function DesignationsScreen() {
  const [status, setStatus] = useState<"active" | "all">("active");
  return (
    <LookupScreen
      kind={DESIGNATIONS}
      query={useDesignations(status)}
      status={status}
      onStatus={setStatus}
    />
  );
}

function LookupScreen({
  kind,
  query,
  status,
  onStatus,
}: {
  kind: LookupKind;
  query: ReturnType<typeof useDepartments> | ReturnType<typeof useDesignations>;
  status: "active" | "all";
  onStatus: (status: "active" | "all") => void;
}) {
  const { can } = useSession();
  const manage = can("employee.manage");
  const mutation = useHrMutation<Lookup>();
  const [editing, setEditing] = useState<Lookup | "new" | null>(null);
  const Icon = kind.icon;
  const rows: readonly Lookup[] = query.data ?? [];
  const toggle = (row: Lookup) =>
    mutation.mutate(
      { method: "patch", path: `${kind.path}/${row.id}`, body: { isActive: !row.isActive } },
      {
        onSuccess: () => toast.success(row.isActive ? `${row.name} stopped` : `${row.name} in use`),
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  return (
    <>
      <PageHeader
        title={kind.title}
        description={kind.description}
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              New {kind.singular}
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 w-full sm:w-56">
        <SelectControl
          id={`${kind.singular}-status`}
          ariaLabel={`Which ${kind.title.toLowerCase()}`}
          value={status}
          onChange={(value) => onStatus(value as "active" | "all")}
          placeholder="In use"
          options={[
            { value: "active", label: "In use" },
            { value: "all", label: "In use and stopped" },
          ]}
        />
      </div>
      {query.isPending ? (
        <PageSkeleton rows={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Icon}
          title={`No ${kind.title.toLowerCase()}`}
          description={manage ? `Add the first ${kind.singular}.` : "None set up yet."}
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label={kind.title}>
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <span className="min-w-0 flex-1 basis-48">
                <span className="font-medium">{row.name}</span>
                {row.grade ? (
                  <Badge tone="neutral" className="ml-2">
                    Grade {row.grade}
                  </Badge>
                ) : null}
                {row.isActive ? null : (
                  <Badge tone="neutral" className="ml-2">
                    Stopped
                  </Badge>
                )}
                <span className="block text-xs text-muted-foreground">
                  {row.employeeCount} {row.employeeCount === 1 ? "person" : "people"}
                </span>
              </span>
              {manage ? (
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(row)}
                    aria-label={`Change ${row.name}`}
                  >
                    <Pencil aria-hidden />
                    Change
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggle(row)}
                    disabled={mutation.isPending}
                    aria-label={`${row.isActive ? "Stop" : "Restart"} ${row.name}`}
                  >
                    {row.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                    {row.isActive ? "Stop" : "Restart"}
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <LookupForm
              key={editing === "new" ? "new" : editing.id}
              kind={kind}
              row={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LookupForm({
  kind,
  row,
  onDone,
  onSaved,
}: {
  kind: LookupKind;
  row: Lookup | null;
  onDone: () => void;
  /** A new record, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: { id: string; name: string }) => void;
}) {
  const mutation = useHrMutation<Lookup>();
  const [id] = useState(uuidv7);
  const [name, setName] = useState(row?.name ?? "");
  const [grade, setGrade] = useState(row?.grade ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() === "") return setProblem(`Name the ${kind.singular}`);
        setProblem(null);
        const gradeValue = kind.withGrade ? { grade: grade.trim() || null } : {};
        mutation.mutate(
          row
            ? {
                method: "patch",
                path: `${kind.path}/${row.id}`,
                body: { name: name.trim(), ...gradeValue },
              }
            : { method: "post", path: kind.path, body: { id, name: name.trim(), ...gradeValue } },
          {
            onSuccess: () => {
              toast.success(row ? `${name.trim()} saved` : `${name.trim()} added`);
              if (!row) onSaved?.({ id, name: name.trim() });
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{row ? `Change ${row.name}` : `New ${kind.singular}`}</DialogTitle>
        <DialogDescription>
          {row
            ? `${row.employeeCount} ${row.employeeCount === 1 ? "person has" : "people have"} it now.`
            : kind.description}
        </DialogDescription>
      </DialogHeader>
      <Field id="lookup-name" label="Name" required>
        <Input
          id="lookup-name"
          value={name}
          maxLength={80}
          placeholder={kind.example}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      {kind.withGrade ? (
        <Field id="lookup-grade" label="Grade" hint="Optional, e.g. G-3">
          <Input
            id="lookup-grade"
            value={grade}
            maxLength={20}
            onChange={(event) => setGrade(event.target.value)}
          />
        </Field>
      ) : null}
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {row ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
