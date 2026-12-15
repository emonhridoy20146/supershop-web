"use client";

import { paisa, type InvestorStoreDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScansField } from "@/features/compliance/registers-parts";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { useInvestorMutation } from "./api";
import {
  agreementEditBody,
  agreementEditProblems,
  endProblems,
  type AgreementEditForm,
  type EndForm,
} from "./investor-model";
import { businessToday } from "./investor-ui";

export function EditDialog({ store, onDone }: { store: InvestorStoreDto; onDone: () => void }) {
  const mutation = useInvestorMutation<InvestorStoreDto>();
  const files = useQuery({
    queryKey: ["files", "meta", store.fileIds],
    queryFn: () =>
      Promise.all(
        store.fileIds.map((fileId) =>
          api.get<AgreementEditForm["files"][number]>(`/files/${fileId}`),
        ),
      ),
  });
  if (files.isPending) return <PageSkeleton />;
  if (files.error) return <ErrorState error={files.error} onRetry={() => void files.refetch()} />;
  return <EditForm store={store} initialFiles={files.data} mutation={mutation} onDone={onDone} />;
}

function EditForm({
  store,
  initialFiles,
  mutation,
  onDone,
}: {
  store: InvestorStoreDto;
  initialFiles: AgreementEditForm["files"];
  mutation: ReturnType<typeof useInvestorMutation<InvestorStoreDto>>;
  onDone: () => void;
}) {
  const [form, setForm] = useState<AgreementEditForm>({
    rent: store.monthlyRentPaisa === null ? null : paisa(store.monthlyRentPaisa),
    note: store.note ?? "",
    files: initialFiles,
  });
  const [tried, setTried] = useState(false);
  const problems = tried ? agreementEditProblems(form) : {};
  const set = (patch: Partial<AgreementEditForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(agreementEditProblems(form)).length > 0) return;
        const body = agreementEditBody(store, form);
        if (!body) {
          onDone();
          return;
        }
        mutation.mutate(
          { method: "patch", path: `/investor-stores/${store.id}`, body },
          {
            onSuccess: () => {
              toast.success("Agreement saved");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change rent or papers</DialogTitle>
        <DialogDescription>
          The share, the money put in and the dates stay as signed. A new rent applies from the next
          monthly charge.
        </DialogDescription>
      </DialogHeader>
      <Field id="edit-rent" label="Monthly rent" hint="Leave empty for none." error={problems.rent}>
        <MoneyInput
          id="edit-rent"
          value={form.rent}
          onChange={(rent) => set({ rent })}
          aria-invalid={Boolean(problems.rent)}
        />
      </Field>
      <Field id="edit-note" label="Note" error={problems.note}>
        <Textarea
          id="edit-note"
          rows={3}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function EndDialog({ store, onDone }: { store: InvestorStoreDto; onDone: () => void }) {
  const today = businessToday();
  const mutation = useInvestorMutation<InvestorStoreDto>();
  const [form, setForm] = useState<EndForm>({
    endsOn: store.endsOn !== null && store.endsOn < today ? store.endsOn : today,
    note: "",
  });
  const [tried, setTried] = useState(false);
  const problems = tried ? endProblems(form, store) : {};
  const set = (patch: Partial<EndForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(endProblems(form, store)).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/investor-stores/${store.id}/end`,
            body: { endsOn: form.endsOn, note: form.note.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Agreement ended");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>End the agreement</DialogTitle>
        <DialogDescription>
          The store stops counting toward {store.investor.name} after the last day. It can end
          earlier than signed, never later, and not before a charge already made.
        </DialogDescription>
      </DialogHeader>
      <Field id="end-date" label="Last day" required error={problems.endsOn}>
        <Input
          id="end-date"
          type="date"
          value={form.endsOn}
          min={store.startsOn}
          max={store.endsOn ?? undefined}
          onChange={(event) => set({ endsOn: event.target.value })}
          aria-invalid={Boolean(problems.endsOn)}
        />
      </Field>
      <Field id="end-note" label="Why it ends" required error={problems.note}>
        <Textarea
          id="end-note"
          rows={3}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      {mutation.error ? (
        <Alert tone="destructive" title="Not ended">
          {errorMessage(mutation.error)}
        </Alert>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Keep it
        </Button>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          {mutation.isPending ? "Ending…" : "End the agreement"}
        </Button>
      </DialogFooter>
    </form>
  );
}
