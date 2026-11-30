import { uuidv7, type OverrideDto, type OverrideType } from "@supershop/shared";
import { ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { PosDataSource } from "../data-source";
import { errorText } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosSelect } from "../ui/select";

/**
 * Manager approval by PIN at the counter (docs/06 §3): who approves, their PIN, why. The API
 * checks the PIN; the approval is then used once by the action within 5 minutes.
 */
function ApprovalDialogBody({
  source,
  open,
  onOpenChange,
  type,
  title,
  description,
  details,
  onApproved,
  children,
}: {
  source: PosDataSource;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: OverrideType;
  title: string;
  description?: ReactNode;
  details?: Record<string, unknown>;
  onApproved: (approval: OverrideDto, reason: string) => Promise<void> | void;
  children?: ReactNode;
}) {
  const [approvers, setApprovers] = useState<{ id: string; name: string }[] | null>(null);
  const [approverId, setApproverId] = useState("");
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    source
      .approvers(type)
      .then((list) => {
        if (!alive) return;
        setApprovers(list);
        if (list.length === 1) setApproverId(list[0]?.id ?? "");
      })
      .catch((failure: unknown) => alive && setError(errorText(failure)));
    return () => {
      alive = false;
    };
  }, [open, source, type]);

  const close = (next: boolean) => {
    if (!next) {
      setPin("");
      setReason("");
      setError(null);
      setApproverId("");
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!approverId) return setError("Choose who approves");
    if (!/^\d{4,6}$/.test(pin)) return setError("Enter the 4 to 6 digit PIN");
    if (reason.trim() === "") return setError("Give a reason");
    setPending(true);
    setError(null);
    try {
      const approval = await source.approve({
        id: uuidv7(),
        type,
        approverId,
        pin,
        reason: reason.trim(),
        details: details ?? {},
      });
      await onApproved(approval, reason.trim());
      close(false);
    } catch (failure) {
      setPin("");
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  return (
    <PosDialog
      open={open}
      onOpenChange={close}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" aria-hidden />
          {title}
        </span>
      }
      description={description}
      footer={
        <>
          <PosButton onClick={() => close(false)} disabled={pending}>
            Cancel
          </PosButton>
          <PosButton
            variant="primary"
            type="submit"
            form="pos-approval"
            disabled={pending}
            aria-busy={pending}
          >
            {pending ? "Checking…" : "Approve"}
          </PosButton>
        </>
      }
    >
      <form
        id="pos-approval"
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {children}
        {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
        <PosField id="pos-approver" label="Approved by">
          <PosSelect
            id="pos-approver"
            value={approverId}
            onChange={(event) => setApproverId(event.target.value)}
          >
            <option value="">
              {approvers === null
                ? "Loading…"
                : approvers.length === 0
                  ? "No one here can approve this"
                  : "Choose a manager"}
            </option>
            {(approvers ?? []).map((approver) => (
              <option key={approver.id} value={approver.id}>
                {approver.name}
              </option>
            ))}
          </PosSelect>
        </PosField>
        <PosField id="pos-approval-pin" label="Manager PIN">
          <PosInput
            id="pos-approval-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
            className="font-mono tracking-widest"
          />
        </PosField>
        <PosField id="pos-approval-reason" label="Reason">
          <PosInput
            id="pos-approval-reason"
            value={reason}
            maxLength={300}
            onChange={(event) => setReason(event.target.value)}
          />
        </PosField>
      </form>
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function ApprovalDialog(props: Parameters<typeof ApprovalDialogBody>[0]) {
  return props.open ? <ApprovalDialogBody {...props} /> : null;
}
