"use client";

import { Skeleton } from "@/components/ui/misc";
import { useAllBranches } from "@/features/settings/common";
import { CheckboxList, SwitchRow } from "@/features/settings/form-controls";

/** Every branch, or the ones ticked: the reach of an API key or a webhook. */
export function BranchChoice({
  id,
  allBranches,
  branchIds,
  onChange,
  error,
  allLabel,
  allDescription,
}: {
  id: string;
  allBranches: boolean;
  branchIds: readonly string[];
  onChange: (patch: { allBranches?: boolean; branchIds?: string[] }) => void;
  error: string | undefined;
  allLabel: string;
  allDescription: string;
}) {
  return (
    <div className="flex flex-col gap-3 md:col-span-2">
      <SwitchRow
        id={`${id}-all`}
        label={allLabel}
        description={allDescription}
        checked={allBranches}
        onCheckedChange={(checked) => onChange({ allBranches: checked })}
      />
      {allBranches ? null : (
        <BranchList
          id={id}
          value={branchIds}
          onChange={(next) => onChange({ branchIds: next })}
          error={error}
        />
      )}
    </div>
  );
}

function BranchList({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: readonly string[];
  onChange: (branchIds: string[]) => void;
  error: string | undefined;
}) {
  const branches = useAllBranches("active");
  if (branches.isPending) return <Skeleton className="h-24" />;
  return (
    <CheckboxList
      id={id}
      legend="Branches"
      columns
      value={value}
      onChange={onChange}
      error={error}
      empty="No active branches."
      options={(branches.data ?? []).map((branch) => ({
        value: branch.id,
        label: (
          <>
            <span className="font-mono">{branch.code}</span> · {branch.name}
          </>
        ),
      }))}
    />
  );
}
