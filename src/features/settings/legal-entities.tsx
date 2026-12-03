"use client";

import {
  bdPhoneSchema,
  binSchema,
  legalEntityCodeSchema,
  tinSchema,
  uuidv7,
  type LegalEntityDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, Pencil, Plus, Power, PowerOff } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { errorMessage, isStale } from "./common";
import { SwitchRow } from "./form-controls";

export const legalEntityKeys = {
  all: ["legal-entities"] as const,
};

/** ORG-13: the companies the branches trade under; the main one is the business profile. */
export function useLegalEntities(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: legalEntityKeys.all,
    queryFn: () => api.get<LegalEntityDto[]>("/legal-entities"),
    staleTime: 60_000,
    enabled: options.enabled ?? true,
  });
}

function useEntityMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<LegalEntityDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [legalEntityKeys.all, ["branches"], ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** ORG-13: one owner's several companies, each with its own BIN, TIN and VAT route. */
export function LegalEntitiesScreen() {
  const { can } = useSession();
  const manage = can("business.update");
  const entities = useLegalEntities();
  const mutation = useEntityMutation();
  const [editing, setEditing] = useState<LegalEntityDto | "new" | null>(null);
  const toggle = (entity: LegalEntityDto) =>
    mutation.mutate(
      {
        method: "patch",
        path: `/legal-entities/${entity.id}`,
        body: { isActive: !entity.isActive, ifUnmodifiedSince: entity.updatedAt },
      },
      {
        onSuccess: () =>
          toast.success(entity.isActive ? `${entity.name} stopped` : `${entity.name} in use`),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  return (
    <>
      <PageHeader
        title="Legal entities"
        description="The companies your branches trade under. Each has its own BIN and TIN, its own VAT return and its own name on receipts and invoices."
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              New legal entity
            </Button>
          ) : undefined
        }
      />
      {entities.isPending ? (
        <PageSkeleton rows={3} />
      ) : entities.isError ? (
        <ErrorState error={entities.error} onRetry={() => void entities.refetch()} />
      ) : entities.data.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="No legal entities"
          description="The main entity appears once the business profile is set."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" aria-label="Legal entities">
          {[...entities.data]
            .sort(
              (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.code.localeCompare(b.code),
            )
            .map((entity) => (
              <li
                key={entity.id}
                className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-base font-semibold">{entity.name}</span>
                    <span className="text-muted-foreground">
                      <span className="font-mono">{entity.code}</span>
                      {entity.legalName && entity.legalName !== entity.name
                        ? ` · ${entity.legalName}`
                        : ""}
                    </span>
                  </div>
                  <span className="flex flex-wrap gap-1">
                    {entity.isDefault ? <Badge tone="info">Main</Badge> : null}
                    <Badge tone={entity.vatRegistered ? "success" : "neutral"}>
                      {entity.vatRegistered ? "VAT registered" : "Not VAT registered"}
                    </Badge>
                    {entity.isActive ? null : <Badge tone="neutral">Stopped</Badge>}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <div>
                    <dt className="text-muted-foreground">BIN</dt>
                    <dd className="font-mono">{entity.bin ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">TIN</dt>
                    <dd className="font-mono">{entity.tin ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Branches</dt>
                    <dd>
                      <Link
                        href={`/settings/branches?legalEntityId=${entity.id}`}
                        className="underline-offset-2 hover:underline"
                      >
                        {entity.branchCount}
                      </Link>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Phone</dt>
                    <dd>{entity.phone ? formatPhone(entity.phone) : "—"}</dd>
                  </div>
                </dl>
                {entity.isDefault ? (
                  <p className="text-muted-foreground">
                    Its registration details are the{" "}
                    <Link href="/settings/business" className="underline">
                      business profile
                    </Link>
                    .
                  </p>
                ) : null}
                {manage ? (
                  <span className="flex flex-wrap gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(entity)}
                      aria-label={`Change ${entity.name}`}
                    >
                      <Pencil aria-hidden />
                      Change
                    </Button>
                    {entity.isDefault ? null : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggle(entity)}
                        disabled={mutation.isPending || (entity.isActive && entity.branchCount > 0)}
                        aria-label={`${entity.isActive ? "Stop" : "Restart"} ${entity.name}`}
                        title={
                          entity.isActive && entity.branchCount > 0
                            ? "Move its branches to another entity first"
                            : undefined
                        }
                      >
                        {entity.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                        {entity.isActive ? "Stop" : "Restart"}
                      </Button>
                    )}
                  </span>
                ) : null}
              </li>
            ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent className="md:max-w-2xl">
          {editing ? (
            <EntityForm
              key={editing === "new" ? "new" : editing.id}
              entity={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function check(
  schema: {
    safeParse: (value: unknown) => { success: boolean; error?: { issues: { message: string }[] } };
  },
  value: string,
  label: string,
): string | null {
  if (value.trim() === "") return null;
  const result = schema.safeParse(value.trim());
  return result.success ? null : `${label}: ${result.error?.issues[0]?.message ?? "check it"}`;
}

function EntityForm({ entity, onDone }: { entity: LegalEntityDto | null; onDone: () => void }) {
  const mutation = useEntityMutation();
  const [id] = useState(uuidv7);
  const main = entity?.isDefault ?? false;
  const [values, setValues] = useState({
    code: entity?.code ?? "",
    name: entity?.name ?? "",
    legalName: entity?.legalName ?? "",
    bin: entity?.bin ?? "",
    tin: entity?.tin ?? "",
    tradeLicenceNo: entity?.tradeLicenceNo ?? "",
    address: entity?.address ?? "",
    phone: entity?.phone ? formatPhone(entity.phone) : "",
    vatRegistered: entity?.vatRegistered ?? false,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof typeof values) => (value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));
  const text = (value: string) => (value.trim() === "" ? null : value.trim());
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const issue =
          (values.name.trim() === "" ? "Name the entity" : null) ??
          (!entity
            ? (check(legalEntityCodeSchema, values.code, "Code") ??
              (values.code.trim() === "" ? "Give it a code" : null))
            : null) ??
          (main ? null : check(binSchema, values.bin, "BIN")) ??
          (main ? null : check(tinSchema, values.tin, "TIN")) ??
          (main ? null : check(bdPhoneSchema, values.phone, "Phone")) ??
          (!main && values.vatRegistered && values.bin.trim() === ""
            ? "A VAT-registered entity needs its BIN"
            : null);
        if (issue) return setProblem(issue);
        setProblem(null);
        const fields = main
          ? { name: values.name.trim() }
          : {
              name: values.name.trim(),
              legalName: text(values.legalName),
              bin: text(values.bin),
              tin: text(values.tin),
              tradeLicenceNo: text(values.tradeLicenceNo),
              address: text(values.address),
              phone: text(values.phone),
              vatRegistered: values.vatRegistered,
            };
        mutation.mutate(
          entity
            ? {
                method: "patch",
                path: `/legal-entities/${entity.id}`,
                body: { ...fields, ifUnmodifiedSince: entity.updatedAt },
              }
            : {
                method: "post",
                path: "/legal-entities",
                body: { id, code: values.code.trim().toUpperCase(), ...fields },
              },
          {
            onSuccess: () => {
              toast.success(entity ? `${fields.name} saved` : `${fields.name} added`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{entity ? `Change ${entity.name}` : "New legal entity"}</DialogTitle>
        <DialogDescription>
          {main
            ? "Only the trading name is changed here; the registration details are the business profile."
            : "Another company of the same owner, with its own registration. Branches are moved to it from the branch form."}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="entity-name" label="Trading name" required hint="Printed on receipts">
          <Input
            id="entity-name"
            value={values.name}
            maxLength={120}
            onChange={(event) => set("name")(event.target.value)}
          />
        </Field>
        <Field
          id="entity-code"
          label="Code"
          required={!entity}
          hint={entity ? "Cannot change." : "e.g. FRESH"}
        >
          <Input
            id="entity-code"
            value={values.code}
            maxLength={12}
            className="font-mono uppercase"
            disabled={entity !== null}
            onChange={(event) => set("code")(event.target.value.toUpperCase())}
          />
        </Field>
      </div>
      {main ? null : (
        <>
          <Field id="entity-legal" label="Legal name" hint="As on the VAT registration">
            <Input
              id="entity-legal"
              value={values.legalName}
              maxLength={160}
              onChange={(event) => set("legalName")(event.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="entity-bin" label="BIN" hint="9 digits, or 13 with the unit suffix">
              <Input
                id="entity-bin"
                inputMode="numeric"
                value={values.bin}
                className="font-mono"
                onChange={(event) => set("bin")(event.target.value)}
              />
            </Field>
            <Field id="entity-tin" label="TIN" hint="12 digits">
              <Input
                id="entity-tin"
                inputMode="numeric"
                value={values.tin}
                className="font-mono"
                onChange={(event) => set("tin")(event.target.value)}
              />
            </Field>
            <Field id="entity-licence" label="Trade licence">
              <Input
                id="entity-licence"
                value={values.tradeLicenceNo}
                maxLength={60}
                onChange={(event) => set("tradeLicenceNo")(event.target.value)}
              />
            </Field>
            <Field id="entity-phone" label="Phone">
              <Input
                id="entity-phone"
                type="tel"
                inputMode="tel"
                value={values.phone}
                onChange={(event) => set("phone")(event.target.value)}
              />
            </Field>
          </div>
          <Field id="entity-address" label="Registered address">
            <Textarea
              id="entity-address"
              value={values.address}
              maxLength={500}
              onChange={(event) => set("address")(event.target.value)}
            />
          </Field>
          <SwitchRow
            id="entity-vat"
            label="Registered for VAT"
            description="Standard VAT on sales and a monthly Mushak-9.1 return of its own; otherwise its sales carry no VAT."
            checked={values.vatRegistered}
            onCheckedChange={(checked) => set("vatRegistered")(checked)}
          />
        </>
      )}
      <FormError
        message={
          problem ??
          (mutation.isError
            ? isStale(mutation.error)
              ? "Someone else changed this entity. Close and open it again."
              : errorMessage(mutation.error)
            : null)
        }
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {entity ? "Save" : "Add legal entity"}
        </Button>
      </DialogFooter>
    </form>
  );
}
