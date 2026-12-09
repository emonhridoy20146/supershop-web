"use client";

import {
  MESSAGE_CHANNEL_LABELS,
  type FeedbackFormDto,
  type UnsubscribeResultDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOff, CheckCircle2, Clock, MessageSquareHeart } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/features/settings/common";
import { api, ApiError } from "@/lib/api";
import { AnswerFields } from "./answer-fields";
import { answerProblem } from "./feedback-checks";
import { answerBody, emptyAnswerForm, type AnswerForm } from "./feedback-model";

const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;
const noRetryOn404 = (count: number, error: unknown) => !notFound(error) && count < 2;

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-muted/40 px-4 py-8">
      <div className="flex w-full max-w-lg flex-col gap-6 rounded-xl border bg-card p-5 shadow-sm sm:p-8">
        {children}
      </div>
    </main>
  );
}

/** MKT-10: the feedback link a customer opens from a message or a receipt. */
export function PublicFeedback({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["public-feedback", token];
  const request = useQuery({
    queryKey,
    queryFn: () => api.get<FeedbackFormDto>(`/public/feedback/${token}`, { branchId: null }),
    retry: noRetryOn404,
  });
  const [form, setForm] = useState<AnswerForm>(emptyAnswerForm);
  const [problem, setProblem] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      api.post<FeedbackFormDto>(`/public/feedback/${token}`, answerBody(form), { branchId: null }),
    onSuccess: (answer) => queryClient.setQueryData(queryKey, answer),
    onError: (failure) => setProblem(errorMessage(failure)),
  });
  if (request.isPending)
    return (
      <PublicShell>
        <PageSkeleton rows={4} />
      </PublicShell>
    );
  if (request.isError)
    return (
      <PublicShell>
        {notFound(request.error) ? (
          <EmptyState
            icon={MessageSquareHeart}
            as="h1"
            title="This feedback link does not open"
            description="It may have been typed wrongly or withdrawn."
          />
        ) : (
          <ErrorState error={request.error} onRetry={() => void request.refetch()} />
        )}
      </PublicShell>
    );
  const data = request.data;
  if (data.answered)
    return (
      <PublicShell>
        <EmptyState
          icon={CheckCircle2}
          as="h1"
          title={`Thank you${data.customerName ? `, ${data.customerName}` : ""}!`}
          description={`Your feedback reached ${data.shop}. It helps us serve you better.`}
        />
      </PublicShell>
    );
  if (data.expired)
    return (
      <PublicShell>
        <EmptyState
          icon={Clock}
          as="h1"
          title="This feedback link has expired"
          description={`You can still tell ${data.shop} at the counter next time.`}
        />
      </PublicShell>
    );
  return (
    <PublicShell>
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {data.branch ? `${data.shop} · ${data.branch}` : data.shop}
        </p>
        <h1 className="text-xl font-semibold">
          {data.customerName ? `${data.customerName}, how did we do?` : "How did we do?"}
        </h1>
        {data.reference ? (
          <p className="text-sm text-muted-foreground">About bill {data.reference}</p>
        ) : null}
      </header>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const found = answerProblem(form);
          setProblem(found);
          if (!found) send.mutate();
        }}
      >
        <AnswerFields
          prefix="fb"
          form={form}
          set={(patch) => setForm((current) => ({ ...current, ...patch }))}
        />
        <FormError message={problem} />
        <Button type="submit" disabled={send.isPending} aria-busy={send.isPending}>
          Send feedback
        </Button>
      </form>
    </PublicShell>
  );
}

/** MKT-03: the opt-out link at the end of every marketing message. */
export function PublicUnsubscribe({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["public-unsubscribe", token];
  const state = useQuery({
    queryKey,
    queryFn: () =>
      api.get<UnsubscribeResultDto>(`/public/unsubscribe/${token}`, { branchId: null }),
    retry: noRetryOn404,
  });
  const [everyChannel, setEveryChannel] = useState(true);
  const [done, setDone] = useState(false);
  const confirm = useMutation({
    mutationFn: () =>
      api.post<UnsubscribeResultDto>(
        `/public/unsubscribe/${token}`,
        { everyChannel },
        { branchId: null },
      ),
    onSuccess: (answer) => {
      queryClient.setQueryData(queryKey, answer);
      setDone(true);
    },
  });
  if (state.isPending)
    return (
      <PublicShell>
        <PageSkeleton rows={3} />
      </PublicShell>
    );
  if (state.isError)
    return (
      <PublicShell>
        {notFound(state.error) ? (
          <EmptyState
            icon={BellOff}
            as="h1"
            title="This link does not open"
            description="It may have been copied only in part. Try the whole link from the message."
          />
        ) : (
          <ErrorState error={state.error} onRetry={() => void state.refetch()} />
        )}
      </PublicShell>
    );
  const data = state.data;
  const channel = data.channel ? MESSAGE_CHANNEL_LABELS[data.channel] : "this channel";
  if (data.unsubscribed || done)
    return (
      <PublicShell>
        <EmptyState
          icon={CheckCircle2}
          as="h1"
          title="You are unsubscribed"
          description={
            done && everyChannel
              ? `${data.shop} will not send you offers by any channel. Bills, receipts and order updates still reach you.`
              : `${data.shop} will not send you offers by ${channel}. Bills, receipts and order updates still reach you.`
          }
        />
      </PublicShell>
    );
  return (
    <PublicShell>
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{data.shop}</p>
        <h1 className="text-xl font-semibold">Stop offers and campaigns?</h1>
        <p className="text-sm text-muted-foreground">
          Bills, receipts and order updates still reach you. You can allow offers again at the
          counter.
        </p>
      </header>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          confirm.mutate();
        }}
      >
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-medium">Stop them</legend>
          {[
            { value: true, label: "By every channel", hint: "SMS, e-mail, WhatsApp and the app." },
            { value: false, label: `Only by ${channel}`, hint: "Other channels stay as they are." },
          ].map((option) => (
            <label
              key={option.label}
              className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary"
            >
              <input
                type="radio"
                name="unsubscribe-scope"
                checked={everyChannel === option.value}
                onChange={() => setEveryChannel(option.value)}
                className="mt-1 size-4 accent-primary"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{option.label}</span>
                <span className="text-sm text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <FormError message={confirm.isError ? errorMessage(confirm.error) : null} />
        <Button type="submit" disabled={confirm.isPending} aria-busy={confirm.isPending}>
          <BellOff aria-hidden />
          Unsubscribe
        </Button>
      </form>
    </PublicShell>
  );
}
