"use client";

import {
  DATA_REQUEST_STATUS_LABELS,
  DATA_REQUEST_TEXT_MAX,
  DATA_REQUEST_TYPE_LABELS,
  DATA_REQUEST_TYPES,
  uuidv7,
  type DataRequestDto,
  type DataRequestType,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Download, FileUser, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { downloadRequestCopy } from "@/features/privacy/requests-download";
import { isOpenRequest, privacyKeys, requestDueText } from "@/features/privacy/model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const NO_BRANCH = { branchId: null } as const;

/** What each request means for the customer, said in their words. */
const TYPE_HELP: Readonly<Record<DataRequestType, string>> = {
  access:
    "A spreadsheet of what we hold about you, your consents and purchases, and who receives it.",
  correction: "Tell us what is wrong and what it should be.",
  erasure:
    "We remove your name, phone, addresses and other details. Your past purchases stay, without your name, as the law needs. Any balance must be used first.",
  objection: "We stop sending you offers and stop using your purchases for recommendations.",
};

const STATUS_TONES = {
  received: "warning",
  verified: "info",
  fulfilled: "success",
  rejected: "neutral",
} as const;

function RequestItem({ request }: { request: DataRequestDto }) {
  const copyReady =
    request.type === "access" && request.verifiedAt !== null && request.status !== "rejected";
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {DATA_REQUEST_TYPE_LABELS[request.type]} ·{" "}
          <span className="font-mono">{request.number}</span>
        </span>
        <Badge tone={STATUS_TONES[request.status]}>
          {DATA_REQUEST_STATUS_LABELS[request.status]}
        </Badge>
      </div>
      <span className="text-xs text-muted-foreground">
        Asked {formatDateTime(request.receivedAt)}
        {isOpenRequest(request) ? ` · ${requestDueText(request)}` : ""}
      </span>
      {request.response ? (
        <p className="text-sm break-words whitespace-pre-line">{request.response}</p>
      ) : null}
      {request.rejectedReason ? (
        <p className="text-sm break-words whitespace-pre-line">
          We could not do this: {request.rejectedReason}
        </p>
      ) : null}
      {copyReady ? (
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void downloadRequestCopy(
                `/store/privacy/requests/${request.id}/export`,
                request.number,
                NO_BRANCH,
              )
            }
          >
            <Download aria-hidden />
            Download your data (Excel)
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** CUS-09 (D-243): the customer asks for their data, a correction, erasure or no marketing. */
export function MyDataRequests() {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: privacyKeys.own,
    queryFn: () => api.get<DataRequestDto[]>("/store/privacy/requests", NO_BRANCH),
  });
  const [id, setId] = useState(uuidv7);
  const [type, setType] = useState<DataRequestType | "">("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ask = useMutation({
    mutationFn: () =>
      api.post<DataRequestDto>(
        "/store/privacy/requests",
        { id, type, details: details.trim(), channel: "web" },
        NO_BRANCH,
      ),
    onSuccess: (created) => {
      toast.success(`Request ${created.number} sent`);
      setId(uuidv7());
      setType("");
      setDetails("");
      return queryClient.invalidateQueries({ queryKey: privacyKeys.own });
    },
    onError: (failure) => setErrors({ form: errorMessage(failure) }),
  });
  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-data-title">
      <h2 id="my-data-title" className="text-base font-semibold">
        Your data
      </h2>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ask about your data</CardTitle>
          <CardDescription>
            You can have a copy of what we hold, correct it, have it erased, or stop marketing. You
            are signed in, so we know it is you. Each request shows the date we answer by.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const problems: Record<string, string> = {};
              if (!type) problems.type = "Choose what you want";
              if (!details.trim()) problems.details = "Tell us a little more";
              if (Object.keys(problems).length > 0) return setErrors(problems);
              setErrors({});
              ask.mutate();
            }}
          >
            <Field id="my-request-type" label="I want" required error={errors.type || undefined}>
              <SelectControl
                id="my-request-type"
                value={type}
                onChange={(value) => {
                  setType(value as DataRequestType);
                  setErrors((current) => ({ ...current, type: "" }));
                }}
                placeholder="Choose"
                invalid={Boolean(errors.type)}
                describedById={errors.type ? "my-request-type-error" : undefined}
                options={DATA_REQUEST_TYPES.map((value) => ({
                  value,
                  label: DATA_REQUEST_TYPE_LABELS[value],
                }))}
              />
            </Field>
            {type ? (
              <Alert
                tone={type === "erasure" ? "warning" : "info"}
                title={DATA_REQUEST_TYPE_LABELS[type]}
              >
                {TYPE_HELP[type]}
              </Alert>
            ) : null}
            <Field
              id="my-request-details"
              label="Details"
              required
              error={errors.details || undefined}
            >
              <Textarea
                {...describedBy("my-request-details", errors.details || undefined)}
                value={details}
                maxLength={DATA_REQUEST_TEXT_MAX}
                rows={3}
                onChange={(event) => {
                  setDetails(event.target.value);
                  setErrors((current) => ({ ...current, details: "" }));
                }}
              />
            </Field>
            <FormError message={errors.form || null} />
            <div>
              <Button type="submit" disabled={ask.isPending} aria-busy={ask.isPending}>
                <Send aria-hidden />
                Send request
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <MyRequestList list={list} />
    </section>
  );
}

function MyRequestList({ list }: { list: UseQueryResult<DataRequestDto[]> }) {
  if (list.isPending) return <PageSkeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  if (list.data.length === 0)
    return (
      <EmptyState
        icon={FileUser}
        title="No requests yet"
        description="Requests you make here or at the shop appear here with their answer."
      />
    );
  return (
    <ol className="flex flex-col gap-2" aria-label="Your requests">
      {list.data.map((request) => (
        <RequestItem key={request.id} request={request} />
      ))}
    </ol>
  );
}
