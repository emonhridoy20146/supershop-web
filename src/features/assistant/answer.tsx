"use client";

import {
  ASSISTANT_ANSWER_STATUS_LABELS,
  type AnalyticsResultDto,
  type AssistantAnswerStatus,
  type AssistantMessageDto,
  type AssistantQueryDto,
  type AssistantSourceDto,
} from "@supershop/shared";
import { BarChart3, BookOpen, ListChecks, Package, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ANALYTICS_ROOT } from "@/features/analytics/nav";
import { MeasureValue } from "@/features/analytics/results";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { useVariant } from "./api";
import {
  answerParts,
  citeNumber,
  orderedSources,
  paramLines,
  queryAnchor,
  SOURCE_TYPE_LABELS,
  sopHref,
  sourceAnchor,
  sourceText,
  workspaceSearch,
} from "./model";

/** AIA-01, AIA-02 (D-226): one answer, its citations, sources and report questions. */

const STATUS_TONES: Readonly<Record<AssistantAnswerStatus, "success" | "warning" | "neutral">> = {
  answered: "success",
  refused: "neutral",
  incomplete: "warning",
};

const SOURCE_ICONS: Readonly<Record<AssistantSourceDto["type"], LucideIcon>> = {
  sop: BookOpen,
  product: Package,
  task: ListChecks,
  report: BarChart3,
};

export function AnswerStatusBadge({ status }: { status: AssistantAnswerStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{ASSISTANT_ANSWER_STATUS_LABELS[status]}</Badge>;
}

/** The answer's words with each `[S1]` as a small numbered link to its source below. */
function AnswerText({ message }: { message: AssistantMessageDto }) {
  const known = new Set(message.sources.map((source) => source.key));
  return (
    <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
      {answerParts(message.text).map((part, index) =>
        part.kind === "text" ? (
          <span key={index}>{part.text}</span>
        ) : (
          <Citation key={index} messageId={message.id} sourceKey={part.key} known={known} />
        ),
      )}
    </p>
  );
}

function Citation({
  messageId,
  sourceKey,
  known,
}: {
  messageId: string;
  sourceKey: string;
  known: ReadonlySet<string>;
}) {
  const label = `Source ${citeNumber(sourceKey)}`;
  if (!known.has(sourceKey)) {
    return <sup className="mx-0.5 text-xs text-muted-foreground">[{citeNumber(sourceKey)}]</sup>;
  }
  return (
    <sup className="mx-0.5">
      <a
        href={`#${sourceAnchor(messageId, sourceKey)}`}
        aria-label={label}
        className="rounded-sm bg-primary/10 px-1 text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {citeNumber(sourceKey)}
      </a>
    </sup>
  );
}

function ProductSource({ source }: { source: AssistantSourceDto }) {
  const { can } = useSession();
  const allowed = can("product.view");
  const variant = useVariant(source.id, allowed);
  if (!allowed || !variant.data) return <>{sourceText(source)}</>;
  return (
    <Link
      href={`/products/${variant.data.productId}`}
      className="underline-offset-4 hover:underline"
    >
      {sourceText(source)}
    </Link>
  );
}

function SourceLabel({ messageId, source }: { messageId: string; source: AssistantSourceDto }) {
  const { can } = useSession();
  const linkClass = "underline-offset-4 hover:underline";
  if (source.type === "sop") {
    return (
      <Link href={sopHref(source.id)} className={linkClass}>
        {sourceText(source)}
      </Link>
    );
  }
  if (source.type === "task" && can("task.view")) {
    return (
      <Link href={`/tasks/${source.id}`} className={linkClass}>
        {sourceText(source)}
      </Link>
    );
  }
  if (source.type === "product") return <ProductSource source={source} />;
  if (source.type === "report") {
    return (
      <a href={`#${queryAnchor(messageId, source.key)}`} className={linkClass}>
        {sourceText(source)}
      </a>
    );
  }
  return <>{sourceText(source)}</>;
}

function Sources({ message }: { message: AssistantMessageDto }) {
  if (message.sources.length === 0) return null;
  const sources = orderedSources(message.sources, message.text);
  return (
    <section aria-label="Sources" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Sources</h3>
      <ol className="flex flex-col gap-1">
        {sources.map((source) => {
          const Icon = SOURCE_ICONS[source.type];
          return (
            <li
              key={source.key}
              id={sourceAnchor(message.id, source.key)}
              className="flex scroll-mt-24 items-start gap-2 rounded-md px-1 text-sm target:bg-primary/10"
            >
              <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">
                {citeNumber(source.key)}
              </span>
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 break-words">
                <span className="sr-only">{SOURCE_TYPE_LABELS[source.type]}: </span>
                <SourceLabel messageId={message.id} source={source} />
                {source.cited ? null : (
                  <span className="text-muted-foreground"> · looked at, not quoted</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function keyLabel(result: AnalyticsResultDto, row: AnalyticsResultDto["rows"][number]) {
  return result.dimensions.map((dimension) => row.keys[dimension.key]?.label ?? "None").join(" · ");
}

function QueryResult({ result }: { result: AnalyticsResultDto }) {
  const whole = result.dimensions.length === 0;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <caption className="sr-only">Result</caption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">
              {whole ? "Period" : result.dimensions.map((dimension) => dimension.label).join(" · ")}
            </TableHead>
            {result.measures.map((measure) => (
              <TableHead key={measure.key} scope="col" className="text-right">
                {measure.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.rows.map((row, index) => (
            <TableRow key={index}>
              <TableCell className="max-w-64 break-words">
                {whole ? "Whole period" : keyLabel(result, row)}
              </TableCell>
              {result.measures.map((measure) => (
                <TableCell key={measure.key} className="text-right tabular-nums">
                  <MeasureValue kind={measure.kind} value={row.values[measure.key] ?? null} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        {whole ? null : (
          <tfoot className="border-t bg-muted/40 font-medium">
            <TableRow>
              <TableCell>Total</TableCell>
              {result.measures.map((measure) => (
                <TableCell key={measure.key} className="text-right tabular-nums">
                  <MeasureValue kind={measure.kind} value={result.totals[measure.key] ?? null} />
                </TableCell>
              ))}
            </TableRow>
          </tfoot>
        )}
      </Table>
    </div>
  );
}

function rowsText(result: AnalyticsResultDto): string {
  const shown = result.rows.length;
  if (!result.truncated && shown === result.totalRows) return "";
  return `The assistant read the first ${String(shown)} of ${String(result.totalRows)} rows. `;
}

/** AIA-02: the report question exactly as it ran, so the asker can check the answer. */
function QueryDetails({ messageId, entry }: { messageId: string; entry: AssistantQueryDto }) {
  const { can } = useSession();
  const { result } = entry;
  return (
    <details
      id={queryAnchor(messageId, entry.key)}
      className="group scroll-mt-24 rounded-md border bg-muted/20 target:ring-2 target:ring-ring"
    >
      <summary className="cursor-pointer rounded-md px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        How this was worked out · source {citeNumber(entry.key)}
      </summary>
      <div className="flex flex-col gap-3 border-t px-3 py-3 text-sm">
        <p>{entry.description}</p>
        <p className="text-muted-foreground">
          {formatDate(result.from)} to {formatDate(result.to)}. {rowsText(result)}
          {result.refreshedThrough
            ? `The reporting store holds figures up to ${formatDate(result.refreshedThrough)}.`
            : "The reporting store has not been filled yet."}
        </p>
        <QueryResult result={result} />
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-muted-foreground">
            The question as it ran on the reporting store
          </p>
          <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap">
            {entry.sql}
          </pre>
          {entry.params.length > 0 ? (
            <pre className="overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap">
              {paramLines(entry.params).join("\n")}
            </pre>
          ) : null}
        </div>
        {can("analytics.view") ? (
          <Link
            href={`${ANALYTICS_ROOT}?${workspaceSearch(entry.query)}`}
            className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Open in the analytics workspace
          </Link>
        ) : null}
      </div>
    </details>
  );
}

export function QuestionBubble({ text, pending = false }: { text: string; pending?: boolean }) {
  return (
    <div className="flex justify-end">
      <p
        className={cn(
          "max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm break-words whitespace-pre-wrap text-primary-foreground",
          pending && "opacity-70",
        )}
      >
        <span className="sr-only">Question: </span>
        {text}
      </p>
    </div>
  );
}

export function AnswerCard({ message }: { message: AssistantMessageDto }) {
  return (
    <article
      aria-label="Answer"
      className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Assistant</span>
        {message.status ? <AnswerStatusBadge status={message.status} /> : null}
      </div>
      <AnswerText message={message} />
      <Sources message={message} />
      {message.queries.map((entry) => (
        <QueryDetails key={entry.key} messageId={message.id} entry={entry} />
      ))}
    </article>
  );
}

export function MessageView({ message }: { message: AssistantMessageDto }) {
  return message.role === "user" ? (
    <QuestionBubble text={message.text} />
  ) : (
    <AnswerCard message={message} />
  );
}
