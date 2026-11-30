"use client";

import { uuidv7, type OverrideDto, type OverrideType } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { Field } from "@/components/form/field";
import { PinDialog } from "@/components/pin-dialog";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";

/**
 * A manager's approval by PIN (docs/06 §3): pick the approver, enter their PIN and a reason;
 * the API checks the PIN and returns an approval the action then uses once within 5 minutes.
 */
export function ApprovalDialog({
  open,
  onOpenChange,
  type,
  title,
  description,
  approveLabel,
  details,
  onApproved,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: OverrideType;
  title: string;
  description?: ReactNode;
  approveLabel: string;
  details?: Record<string, unknown>;
  /** Runs the action with the approval; an error thrown here is shown in the dialog. */
  onApproved: (approval: OverrideDto, reason: string) => Promise<void>;
  children?: ReactNode;
}) {
  const { activeBranch } = useSession();
  const [approverId, setApproverId] = useState("");
  const [approverError, setApproverError] = useState<string | undefined>();
  const approvers = useQuery({
    queryKey: ["overrides", "approvers", type, activeBranch?.id ?? null],
    queryFn: () =>
      api.get<{ id: string; name: string }[]>("/overrides/approvers", { query: { type } }),
    enabled: open,
  });
  const options = (approvers.data ?? []).map((user) => ({ value: user.id, label: user.name }));
  const chosen = approverId || (options.length === 1 ? (options[0]?.value ?? "") : "");
  return (
    <PinDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setApproverId("");
          setApproverError(undefined);
        }
        onOpenChange(next);
      }}
      title={title}
      description={description}
      approveLabel={approveLabel}
      onApprove={async ({ pin, reason }) => {
        if (!chosen) {
          setApproverError("Choose who approves");
          throw new Error("Choose who approves");
        }
        const approval = await api.post<OverrideDto>("/overrides", {
          id: uuidv7(),
          type,
          approverId: chosen,
          pin,
          reason,
          details: details ?? {},
        });
        await onApproved(approval, reason);
      }}
    >
      {children}
      <Field
        id="approval-approver"
        label="Approved by"
        error={approverError}
        hint={
          approvers.isError
            ? "The list of managers could not be loaded."
            : approvers.data && options.length === 0
              ? "No one with a PIN may approve this at this branch."
              : undefined
        }
      >
        <SelectControl
          id="approval-approver"
          value={chosen}
          onChange={(value) => {
            setApproverError(undefined);
            setApproverId(value);
          }}
          placeholder={approvers.isPending ? "Loading…" : "Choose a manager"}
          options={options}
          invalid={Boolean(approverError)}
        />
      </Field>
    </PinDialog>
  );
}
