"use client";

import {
  formatQty,
  MAX_ORDER_PROBLEM_PHOTOS,
  milliQty,
  ORDER_PROBLEM_KIND_LABELS,
  ORDER_PROBLEM_KINDS,
  ORDER_PROBLEM_REFUND_STATE_LABELS,
  ORDER_PROBLEM_REMEDIES,
  ORDER_PROBLEM_REMEDY_LABELS,
  ORDER_PROBLEM_STATUS_LABELS,
  paisa,
  uuidv7,
  type FileDto,
  type OrderProblemDto,
  type OrderProblemKind,
  type OrderProblemRemedy,
  type StoreOrderDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageSquareWarning, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Choices } from "@/components/form/choices";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PROBLEM_STATUS_TONES, REFUND_STATE_TONES } from "@/features/orders/problems-model";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { NO_BRANCH, storeKeys, useStoreOrder } from "./api";
import {
  emptyReport,
  reportableItems,
  reportBody,
  reportProblems,
  reportValue,
  windowText,
  type ReportableItem,
  type ReportForm,
  type ReportLine,
} from "./problem-model";

/**
 * ONL-24 (D-207): the customer reports a problem with a delivered order — the lines and what was
 * wrong, photos, and a replacement, wallet credit or refund — and sees where each report stands.
 */

const REMEDY_NOTES: Readonly<Record<OrderProblemRemedy, string>> = {
  replacement: "We deliver the same items again, with no delivery fee.",
  wallet: "The value goes to your wallet as soon as the shop approves.",
  refund: "The money goes back the way you paid.",
};

const problemsKey = (orderId: string) => [...storeKeys.order(orderId), "problems"] as const;
const reportPath = (orderId: string) => `/orders/${encodeURIComponent(orderId)}/report`;

function useOrderProblems(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: problemsKey(orderId),
    queryFn: () =>
      api.get<OrderProblemDto[]>(
        `/store/orders/${encodeURIComponent(orderId)}/problems`,
        NO_BRANCH,
      ),
    enabled,
  });
}

function ReportSummary({ problem }: { problem: OrderProblemDto }) {
  const remedy = problem.remedy ?? problem.requestedRemedy;
  return (
    <li className="flex flex-col gap-1 px-6 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={PROBLEM_STATUS_TONES[problem.status]}>
          {ORDER_PROBLEM_STATUS_LABELS[problem.status]}
        </Badge>
        <span className="text-muted-foreground">Sent {formatDateTime(problem.reportedAt)}</span>
      </div>
      <p className="break-words">
        {problem.lines
          .map(
            (line) =>
              `${line.variant.name} × ${formatQty(milliQty(line.approvedQtyMilli ?? line.qtyMilli))} (${ORDER_PROBLEM_KIND_LABELS[line.kind].toLowerCase()})`,
          )
          .join(", ")}
      </p>
      <p className="text-muted-foreground">
        {problem.remedy && problem.remedy !== problem.requestedRemedy
          ? `The shop chose: ${ORDER_PROBLEM_REMEDY_LABELS[remedy].toLowerCase()}`
          : `You asked: ${ORDER_PROBLEM_REMEDY_LABELS[remedy].toLowerCase()}`}
      </p>
      {problem.status === "approved" && problem.refund.state !== "none" ? (
        <p className="flex flex-wrap items-center gap-2">
          <Badge tone={REFUND_STATE_TONES[problem.refund.state]}>
            {ORDER_PROBLEM_REFUND_STATE_LABELS[problem.refund.state]}
          </Badge>
          <Money value={paisa(problem.refund.amountPaisa)} className="font-medium" />
        </p>
      ) : null}
      {problem.replacementOrder ? (
        <Link
          href={`/orders/${problem.replacementOrder.id}`}
          className="self-start text-primary underline-offset-4 hover:underline"
        >
          Replacement order {problem.replacementOrder.number}
        </Link>
      ) : null}
      {problem.resolutionNote ? (
        <p className="break-words text-muted-foreground">
          The shop says: “{problem.resolutionNote}”
        </p>
      ) : null}
    </li>
  );
}

/** On the customer's delivered order: until when to report, the reports sent, and the button. */
export function MyOrderProblems({ order }: { order: StoreOrderDto }) {
  const delivered = order.status === "delivered";
  const problems = useOrderProblems(order.id, delivered);
  if (!delivered) return null;
  const open = reportableItems(order);
  const window = windowText(order, new Date());
  const sent = problems.data ?? [];
  if (!window && open.length === 0 && sent.length === 0 && !problems.isError) return null;
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base">Problem with the order?</CardTitle>
          {window ? <p className="text-sm text-muted-foreground">{window}</p> : null}
        </div>
        {open.length > 0 ? (
          <Button asChild variant="outline" className="self-start">
            <Link href={reportPath(order.id)}>
              <MessageSquareWarning aria-hidden />
              Report a problem
            </Link>
          </Button>
        ) : null}
      </CardHeader>
      {problems.isError ? (
        <CardContent>
          <ErrorState error={problems.error} onRetry={() => void problems.refetch()} />
        </CardContent>
      ) : null}
      {sent.length > 0 ? (
        <CardContent className="p-0">
          <ul className="divide-y border-t" aria-label="Problems you reported">
            {sent.map((problem) => (
              <ReportSummary key={problem.id} problem={problem} />
            ))}
          </ul>
        </CardContent>
      ) : null}
    </Card>
  );
}

function LinePicker({
  item,
  line,
  problems,
  onChange,
}: {
  item: ReportableItem;
  line: ReportLine;
  problems: Record<string, string>;
  onChange: (line: ReportLine) => void;
}) {
  const id = `problem-${item.id}`;
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          checked={line.on}
          onCheckedChange={(on) => onChange({ ...line, on: on === true })}
          className="mt-0.5"
        />
        <Label htmlFor={id} className="flex min-w-0 flex-col items-start gap-0.5 font-normal">
          <span className="font-medium break-words">{item.name}</span>
          <span className="text-xs text-muted-foreground">
            Up to {formatQty(milliQty(item.reportableQtyMilli))}
            {item.fresh ? " · fresh, report it sooner" : ""}
          </span>
        </Label>
      </div>
      {line.on ? (
        <div className="grid gap-3 sm:grid-cols-[8rem_1fr] sm:pl-7">
          <Field id={`${id}-qty`} label="How many" required error={problems[`qty-${item.id}`]}>
            <Input
              id={`${id}-qty`}
              inputMode="decimal"
              value={line.qty}
              onChange={(event) => onChange({ ...line, qty: event.target.value })}
            />
          </Field>
          <Field
            id={`${id}-kind`}
            label="What was wrong"
            required
            error={problems[`kind-${item.id}`]}
          >
            <SelectControl
              id={`${id}-kind`}
              value={line.kind}
              onChange={(kind) => onChange({ ...line, kind: kind as OrderProblemKind })}
              options={ORDER_PROBLEM_KINDS.map((kind) => ({
                value: kind,
                label: ORDER_PROBLEM_KIND_LABELS[kind],
              }))}
              placeholder="Choose"
            />
          </Field>
        </div>
      ) : null}
    </li>
  );
}

function Photos({
  photos,
  onChange,
  error,
}: {
  photos: readonly FileDto[];
  onChange: (photos: readonly FileDto[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Photos</legend>
      <p className="text-xs text-muted-foreground">
        Up to {MAX_ORDER_PROBLEM_PHOTOS}. A photo of the item and its label helps the shop decide
        quickly.
      </p>
      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Your photos">
          {photos.map((photo, index) => (
            <li key={photo.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from the API, not an optimisable asset */}
              <img
                src={photo.url}
                alt={`Photo ${index + 1}`}
                className="aspect-square w-full rounded-md border object-cover"
              />
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="absolute top-1 right-1"
                aria-label={`Remove photo ${index + 1}`}
                onClick={() => onChange(photos.filter((entry) => entry.id !== photo.id))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {photos.length < MAX_ORDER_PROBLEM_PHOTOS ? (
        <ImageUploadButton
          purpose="order_problem_photo"
          onUploaded={(file) => onChange([...photos, file])}
        >
          Add a photo
        </ImageUploadButton>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function ReportFormView({ order, itemId }: { order: StoreOrderDto; itemId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const items = reportableItems(order);
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<ReportForm>(() => emptyReport(items, itemId));
  const [photos, setPhotos] = useState<readonly FileDto[]>([]);
  const [tried, setTried] = useState(false);
  const send = useMutation({
    mutationFn: (body: object) =>
      api.post<OrderProblemDto>(
        `/store/orders/${encodeURIComponent(order.id)}/problems`,
        body,
        NO_BRANCH,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: storeKeys.order(order.id) });
      toast.success("Report sent. The shop replies by SMS and here on your order.");
      router.push(`/orders/${order.id}`);
    },
    onError: () => setId(uuidv7()),
  });
  const withPhotos = { ...form, photoIds: photos.map((photo) => photo.id) };
  const problems = reportProblems(withPhotos, items);
  const shown = tried ? { ...problems, ...fieldErrorsOf(send.error) } : {};
  const value = reportValue(withPhotos, items);
  return (
    <form
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        send.mutate(reportBody(id, withPhotos, items));
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Which items</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 p-0 pb-4">
          <ul className="divide-y border-y" aria-label="Items on the order">
            {items.map((item) => (
              <LinePicker
                key={item.id}
                item={item}
                line={form.lines[item.id] ?? { on: false, qty: "", kind: "" }}
                problems={shown}
                onChange={(line) =>
                  setForm((before) => ({ ...before, lines: { ...before.lines, [item.id]: line } }))
                }
              />
            ))}
          </ul>
          {shown.lines ? (
            <p role="alert" className="px-4 text-xs font-medium text-destructive-strong">
              {shown.lines}
            </p>
          ) : null}
          {value > 0 ? (
            <p className="px-4 text-sm text-muted-foreground">
              These cost <Money value={value} className="font-medium text-foreground" /> on the
              order. The shop confirms the amount.
            </p>
          ) : null}
        </CardContent>
      </Card>
      <Field id="problem-note" label="What happened" required error={shown.note}>
        <Textarea
          id="problem-note"
          rows={4}
          value={form.note}
          onChange={(event) => setForm((before) => ({ ...before, note: event.target.value }))}
        />
      </Field>
      <Photos photos={photos} onChange={setPhotos} error={shown.photos} />
      <Choices<OrderProblemRemedy | "">
        name="problem-remedy"
        legend="What would you like"
        value={form.remedy}
        options={ORDER_PROBLEM_REMEDIES.map((remedy) => ({
          value: remedy,
          label: ORDER_PROBLEM_REMEDY_LABELS[remedy],
          note: REMEDY_NOTES[remedy],
        }))}
        onChange={(remedy) => setForm((before) => ({ ...before, remedy }))}
      />
      {shown.remedy ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {shown.remedy}
        </p>
      ) : null}
      <FormError message={send.error ? errorMessage(send.error) : null} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={send.isPending} aria-busy={send.isPending}>
          {send.isPending ? "Sending…" : "Send the report"}
        </Button>
        <Button asChild variant="ghost">
          <Link href={`/orders/${order.id}`}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

/** `/orders/[id]/report`: the form, for a delivered order still inside its window. */
export function ReportProblemPage({ orderId, itemId }: { orderId: string; itemId?: string }) {
  const order = useStoreOrder(orderId);
  if (order.isPending) return <PageSkeleton rows={4} />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const data = order.data;
  const window = windowText(data, new Date());
  const open = reportableItems(data);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link
          href={`/orders/${data.id}`}
          className="flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Order {data.number}
        </Link>
        <h1 className="text-2xl font-semibold">Report a problem</h1>
        <p className="text-sm text-muted-foreground">
          Delivered at {data.branch.name}. {window ?? ""}
        </p>
      </div>
      {open.length > 0 ? <ReportFormView order={data} itemId={itemId} /> : null}
      {open.length === 0 && data.status === "delivered" ? (
        <Alert tone="info" title="Nothing left to report">
          Every item is already in a report, or the time to report has passed. Your reports are on
          the order.
        </Alert>
      ) : null}
      {data.status === "delivered" ? null : (
        <EmptyState
          icon={MessageSquareWarning}
          title="Not delivered yet"
          description="You can report a problem once the order is delivered."
        />
      )}
    </div>
  );
}
