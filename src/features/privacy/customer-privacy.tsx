"use client";

import {
  DATA_REQUEST_TEXT_MAX,
  DATA_REQUEST_TYPE_LABELS,
  type CustomerDto,
  type DataRequestDto,
} from "@supershop/shared";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Ban, FileUser, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { NoteStepForm, usePrivacyMutation } from "./common";
import { newRequestHref, privacyKeys, requestDueText, requestRoute } from "./model";
import { ErasureBlockers, RequestStatusBadges } from "./request-parts";

/** Requests of one customer shown per status; a customer rarely makes more. */
const CUSTOMER_REQUESTS_SHOWN = 50;

/** The customer page's Privacy tab: their requests, what stops erasure, and erase. */
export function CustomerPrivacy({ customer }: { customer: Pick<CustomerDto, "id" | "name"> }) {
  const router = useRouter();
  const { can } = useSession();
  const [erasing, setErasing] = useState(false);
  const list = useQuery({
    queryKey: privacyKeys.requests({ customerId: customer.id, status: "all" }),
    queryFn: async () =>
      (
        await Promise.all(
          (["open", "fulfilled", "rejected"] as const).map((status) =>
            api.list<DataRequestDto>("/privacy/requests", {
              query: { customerId: customer.id, status, pageSize: CUSTOMER_REQUESTS_SHOWN },
            }),
          ),
        )
      ).flatMap((page) => page.data),
  });
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <ErasureBlockers customerId={customer.id} />
      {can("privacy.manage") ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => router.push(newRequestHref(customer.id))}>
            <Plus aria-hidden />
            Take a data request
          </Button>
          <Button variant="outline" onClick={() => setErasing(true)}>
            <Ban aria-hidden />
            Erase the customer
          </Button>
        </div>
      ) : null}
      <section aria-labelledby="customer-requests-title" className="flex flex-col gap-2">
        <h2 id="customer-requests-title" className="font-semibold">
          Data requests
        </h2>
        <CustomerRequestList list={list} />
      </section>
      <Dialog open={erasing} onOpenChange={setErasing}>
        <DialogContent>
          {erasing ? <EraseForm customer={customer} onDone={() => setErasing(false)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CustomerRequestList({ list }: { list: UseQueryResult<DataRequestDto[]> }) {
  if (list.isPending) return <PageSkeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  if (list.data.length === 0)
    return (
      <EmptyState
        icon={FileUser}
        title="No data requests"
        description="Requests this customer makes for their data appear here."
      />
    );
  return (
    <ul className="flex flex-col gap-2">
      {list.data.map((request) => (
        <li key={request.id}>
          <Link
            href={requestRoute(request.id)}
            className="flex flex-col gap-1 rounded-lg border p-3 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="text-sm font-medium">
              {DATA_REQUEST_TYPE_LABELS[request.type]} ·{" "}
              <span className="font-mono">{request.number}</span>
            </span>
            <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {requestDueText(request)}
              <RequestStatusBadges request={request} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EraseForm({
  customer,
  onDone,
}: {
  customer: Pick<CustomerDto, "id" | "name">;
  onDone: () => void;
}) {
  const mutation = usePrivacyMutation<{ rows: Record<string, number> }>();
  return (
    <NoteStepForm
      title="Erase the customer"
      description={`${customer.name}'s name, phone, addresses and other personal details are blanked now, and the customer is made inactive. Sales, VAT records and documents the law needs stay, without the name. It cannot be undone. For a customer's own request, record it as a data request instead.`}
      label="Why the customer is erased"
      submitLabel="Erase customer"
      emptyMessage="Write why the customer is erased"
      maxLength={DATA_REQUEST_TEXT_MAX}
      destructive
      pending={mutation.isPending}
      onCancel={onDone}
      onSubmit={(reason, fail) =>
        mutation.mutate(
          { path: `/privacy/customers/${customer.id}/erase`, body: { reason } },
          {
            onSuccess: () => {
              toast.success("Customer erased");
              onDone();
            },
            onError: (failure) => fail(errorMessage(failure)),
          },
        )
      }
    >
      <ErasureBlockers customerId={customer.id} />
    </NoteStepForm>
  );
}
