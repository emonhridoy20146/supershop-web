"use client";

import type { FeatureFlagDto } from "@supershop/shared";
import { Flag, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { formatDateTime } from "@/lib/format";
import { useFeatureFlags, useSetFlag } from "./api";
import {
  enforcedText,
  flagBody,
  flagForm,
  flagProblems,
  flagSummary,
  type BranchChoice,
  type FlagForm,
} from "./flags-model";

const BRANCH_CHOICES: readonly { value: BranchChoice; label: string }[] = [
  { value: "follow", label: "As the business" },
  { value: "on", label: "On here" },
  { value: "off", label: "Off here" },
];

function FlagDialog({
  flag,
  branches,
  onClose,
}: {
  flag: FeatureFlagDto;
  branches: readonly { id: string; name: string }[];
  onClose: () => void;
}) {
  const save = useSetFlag();
  const [form, setForm] = useState<FlagForm>(() => flagForm(flag, branches));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const submit = async () => {
    const found = flagProblems(form);
    setProblems(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    try {
      await save.mutateAsync({ key: flag.key, body: flagBody(form) });
      toast.success(`${flag.label} saved`);
      onClose();
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{flag.label}</DialogTitle>
            <DialogDescription>{flag.description}</DialogDescription>
          </DialogHeader>
          <SwitchRow
            id="flag-enabled"
            label="On for the business"
            description="Every branch follows this unless it is set differently below."
            checked={form.enabled}
            onCheckedChange={(enabled) => setForm({ ...form, enabled })}
          />
          {branches.length > 0 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Branches</legend>
              {branches.map((branch) => (
                <div
                  key={branch.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span id={`flag-branch-${branch.id}-label`}>{branch.name}</span>
                  <div className="w-40">
                    <SelectControl
                      id={`flag-branch-${branch.id}`}
                      ariaLabel={`${branch.name}: ${flag.label}`}
                      value={form.branches[branch.id] ?? "follow"}
                      onChange={(value) =>
                        setForm({
                          ...form,
                          branches: { ...form.branches, [branch.id]: value as BranchChoice },
                        })
                      }
                      options={BRANCH_CHOICES}
                      placeholder="As the business"
                    />
                  </div>
                </div>
              ))}
            </fieldset>
          ) : null}
          <Field id="flag-note" label="Why" required error={problems.note}>
            <Textarea
              {...describedBy("flag-note", problems.note)}
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
              placeholder="e.g. Trying it at one branch first"
            />
          </Field>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FlagCard({ flag, onEdit }: { flag: FeatureFlagDto; onEdit: () => void }) {
  return (
    <li>
      <Card className="h-full">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <span>{flag.label}</span>
            <Badge tone={flag.enabled ? "success" : "neutral"}>{flagSummary(flag)}</Badge>
          </CardTitle>
          <Button size="sm" variant="outline" onClick={onEdit} aria-label={`Change ${flag.label}`}>
            <Pencil aria-hidden />
            Change
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>{flag.description}</p>
          <p className="text-muted-foreground">{enforcedText(flag.enforcedBy)}.</p>
          {flag.branches.length > 0 ? (
            <ul aria-label={`${flag.label}: branch exceptions`} className="flex flex-wrap gap-1">
              {flag.branches.map((entry) => (
                <li key={entry.branch.id}>
                  <Badge tone="outline">
                    {entry.branch.name}: {entry.enabled ? "on" : "off"}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {flag.updatedAt
              ? `Changed ${formatDateTime(flag.updatedAt)} by ${flag.updatedBy?.name ?? "the system"}`
              : `Default: ${flag.defaultEnabled ? "on" : "off"}`}
          </p>
        </CardContent>
      </Card>
    </li>
  );
}

/** OPS-05: switch features on or off for the business and branch by branch. */
export function FeatureFlagsPage() {
  const flags = useFeatureFlags();
  const branches = useAllBranches("active");
  const [editing, setEditing] = useState<FeatureFlagDto | null>(null);
  const header = (
    <PageHeader
      title="Feature flags"
      description="Turn features on or off for the whole business, or try one at a few branches first."
      breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Feature flags" }]}
    />
  );
  if (flags.isPending || branches.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={4} />
      </>
    );
  if (flags.isError || branches.isError) {
    const retry = () => {
      void flags.refetch();
      void branches.refetch();
    };
    return (
      <>
        {header}
        <ErrorState error={flags.error ?? branches.error} onRetry={retry} />
      </>
    );
  }
  return (
    <>
      {header}
      {flags.data.length === 0 ? (
        <EmptyState icon={Flag} title="No feature flags" description="This version has none." />
      ) : (
        <ul aria-label="Feature flags" className="grid gap-4 lg:grid-cols-2">
          {flags.data.map((flag) => (
            <FlagCard key={flag.key} flag={flag} onEdit={() => setEditing(flag)} />
          ))}
        </ul>
      )}
      {editing ? (
        <FlagDialog
          key={editing.key}
          flag={editing}
          branches={branches.data}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
