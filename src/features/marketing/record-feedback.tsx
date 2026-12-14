"use client";

import { formatBdPhone, uuidv7, type CustomerDto, type FeedbackDto } from "@supershop/shared";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_CUSTOMER } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { api } from "@/lib/api";
import { useMarketingMutation } from "./api";
import { AnswerFields } from "./answer-fields";
import { emptyRecordForm, recordBody, type RecordForm } from "./feedback-model";
import { recordProblem } from "./feedback-checks";

const PICKER_SIZE = 20;
/** A dialog with one message line: the API's field message reads better than the generic one. */
const firstProblem = (failure: unknown) =>
  Object.values(fieldErrorsOf(failure))[0] ?? errorMessage(failure);

const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data;

/** MKT-10: feedback a customer gave staff at the counter or on the phone, typed in for a branch. */
export function RecordDialog({ branchId, onClose }: { branchId: string; onClose: () => void }) {
  const mutation = useMarketingMutation<FeedbackDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<RecordForm>(emptyRecordForm);
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = recordProblem(form, id, branchId);
            setProblem(found);
            if (found) return;
            mutation.mutate(
              { path: "/feedback", body: recordBody(form, id, branchId) },
              {
                onSuccess: () => {
                  toast.success("Feedback recorded");
                  onClose();
                },
                onError: (failure) => setProblem(firstProblem(failure)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Record feedback</DialogTitle>
            <DialogDescription>
              What a customer told you at the counter or on the phone, for this branch.
            </DialogDescription>
          </DialogHeader>
          <Field id="fb-customer" label="Customer" hint="Optional: leave empty for a walk-in.">
            <EntityPicker<CustomerDto>
              create={CREATE_CUSTOMER}
              id="fb-customer"
              value={customer}
              onChange={(picked) => {
                setCustomer(picked);
                setForm((current) => ({ ...current, customerId: picked?.id ?? null }));
              }}
              search={searchCustomers}
              getKey={(entry) => entry.id}
              renderOption={(entry) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{entry.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{entry.code}</span>
                    {entry.phone ? ` · ${formatBdPhone(entry.phone)}` : ""}
                  </span>
                </span>
              )}
              renderValue={(entry) => entry.name}
              placeholder="Search customers"
              queryKey={["customers", "feedback-picker"]}
            />
          </Field>
          <AnswerFields
            prefix="fb-staff"
            form={form}
            set={(patch) => setForm((current) => ({ ...current, ...patch }))}
          />
          <FormError message={problem} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Record feedback
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
