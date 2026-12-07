"use client";

import {
  APPROVAL_STEP_ACTION_LABELS,
  AUDIT_ACTIONS,
  DOC_REF_TYPE_LABELS,
  MAX_COMMENT_FILES,
  MAX_PAGE_SIZE,
  uuidv7,
  type ApprovalStepAction,
  type CommentDto,
  type DocRefType,
  type DocumentActivityDto,
  type FileDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  AtSign,
  FileText,
  ListPlus,
  MessageSquare,
  Paperclip,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ImageUploadButton } from "@/components/image-upload";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { useWorkflowMutation, workflowKeys } from "./api";
import { docLink, mentionsInText, type Mention } from "./model";
import { canFindPeople, PersonPicker } from "./people";

const auditLabels = AUDIT_ACTIONS as Record<string, string>;
const COMMENT_MAX = 4000;

const activityKey = (refType: DocRefType, refId: string) =>
  workflowKeys.list("activity", { refType, refId });

/** What one feed entry says after the person's name. */
function actionText(entry: DocumentActivityDto): string {
  if (entry.kind === "comment")
    return entry.action === "removed" ? "removed a comment" : "commented";
  if (entry.kind === "approval") {
    const label =
      APPROVAL_STEP_ACTION_LABELS[entry.action as ApprovalStepAction] ?? entry.action ?? "";
    return label.toLowerCase();
  }
  const action = entry.action ?? "";
  return (auditLabels[action] ?? action).toLowerCase();
}

function CommentFiles({ files }: { files: CommentDto["files"] }) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Attachments">
      {files.map((file, index) => (
        <li key={file.id}>
          <a
            href={file.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs underline-offset-2 hover:underline"
          >
            <FileText aria-hidden className="size-3.5" />
            {file.name ?? `Attachment ${String(index + 1)}`}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Entry({
  entry,
  comment,
  mine,
  onRemove,
}: {
  entry: DocumentActivityDto;
  comment: CommentDto | undefined;
  mine: boolean;
  onRemove: () => void;
}) {
  const removable =
    entry.kind === "comment" && mine && comment !== undefined && comment.removedAt === null;
  return (
    <li className="relative flex flex-col gap-1 border-l pb-4 pl-4 last:pb-0">
      <span
        aria-hidden
        className={
          entry.kind === "comment"
            ? "absolute -left-1 top-1.5 size-2 rounded-full bg-info"
            : "absolute -left-1 top-1.5 size-2 rounded-full bg-primary"
        }
      />
      <span className="flex flex-wrap items-center gap-x-1 text-sm">
        <span className="font-medium">{entry.by?.name ?? "System"}</span>
        <span className="text-muted-foreground">{actionText(entry)}</span>
        {entry.kind === "approval" ? <Badge tone="info">Approval</Badge> : null}
      </span>
      <time
        dateTime={entry.at}
        title={formatDateTime(entry.at)}
        className="text-xs text-muted-foreground"
      >
        {formatRelative(entry.at)}
      </time>
      {entry.kind === "comment" && entry.text ? (
        <div className="flex flex-col gap-1.5 rounded-md border bg-muted/40 p-2">
          <p className="text-sm break-words whitespace-pre-wrap">{entry.text}</p>
          {comment && comment.mentions.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              Told {comment.mentions.map((person) => person.name).join(", ")}
            </span>
          ) : null}
          {comment ? <CommentFiles files={comment.files} /> : null}
          {removable ? (
            <Button variant="ghost" size="sm" className="self-end" onClick={onRemove}>
              Remove
            </Button>
          ) : null}
        </div>
      ) : null}
      {entry.kind !== "comment" && entry.text ? <p className="text-xs">“{entry.text}”</p> : null}
    </li>
  );
}

/** The comment box: text, @mentions and up to five attachments. Ctrl+Enter posts. */
function Composer({
  refType,
  refId,
  people,
}: {
  refType: DocRefType;
  refId: string;
  people: readonly Mention[];
}) {
  const { can, me } = useSession();
  const mutation = useWorkflowMutation<CommentDto>();
  const [id, setId] = useState(uuidv7);
  const [body, setBody] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [files, setFiles] = useState<FileDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const others = people.filter((person) => person.id !== me?.user.id);
  const mention = (person: Mention | null) => {
    if (!person) return;
    setMentions((current) => [...current, person]);
    setBody(
      (current) =>
        `${current}${current === "" || current.endsWith(" ") ? "" : " "}@${person.name} `,
    );
  };
  const post = () => {
    if (body.trim() === "") return setError("Write the comment first");
    mutation.mutate(
      {
        path: "/comments",
        body: {
          id,
          refType,
          refId,
          body: body.trim(),
          mentionUserIds: mentionsInText(body, mentions).map((person) => person.id),
          fileIds: files.map((file) => file.id),
        },
      },
      {
        onSuccess: () => {
          toast.success("Comment posted");
          setId(uuidv7());
          setBody("");
          setMentions([]);
          setFiles([]);
          setError(null);
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    );
  };
  const fieldId = `comment-${refId}`;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        post();
      }}
    >
      <label htmlFor={fieldId} className="text-sm font-medium">
        Add a comment
      </label>
      <Textarea
        id={fieldId}
        value={body}
        maxLength={COMMENT_MAX}
        placeholder="A note for colleagues. Mention someone to tell them."
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        onChange={(event) => {
          setBody(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            post();
          }
        }}
      />
      {error ? (
        <p
          id={`${fieldId}-error`}
          role="alert"
          className="text-xs font-medium text-destructive-strong"
        >
          {error}
        </p>
      ) : null}
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Files to attach">
          {files.map((file, index) => (
            <li
              key={file.id}
              className="flex items-center gap-1 rounded-md border py-0.5 pl-2 text-xs"
            >
              {file.originalName ?? `Attachment ${String(index + 1)}`}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${file.originalName ?? "attachment"}`}
                onClick={() =>
                  setFiles((current) => current.filter((entry) => entry.id !== file.id))
                }
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-48 flex-1">
          {canFindPeople(can) ? (
            <PersonPicker
              id={`${fieldId}-mention`}
              value={null}
              onChange={mention}
              placeholder="@ Mention someone"
            />
          ) : (
            <SelectControl
              id={`${fieldId}-mention`}
              ariaLabel="Mention someone"
              value=""
              onChange={(personId) =>
                mention(others.find((person) => person.id === personId) ?? null)
              }
              options={others.map((person) => ({ value: person.id, label: person.name }))}
              placeholder={
                others.length === 0
                  ? "Nobody else here to mention yet"
                  : "@ Mention someone on this document"
              }
              disabled={others.length === 0}
            />
          )}
        </div>
        {files.length < MAX_COMMENT_FILES ? (
          <ImageUploadButton
            purpose="document_attachment"
            size="sm"
            onUploaded={(file) => setFiles((current) => [...current, file])}
          >
            <Paperclip aria-hidden />
            Attach
          </ImageUploadButton>
        ) : null}
        <Button type="submit" size="sm" disabled={mutation.isPending}>
          <MessageSquare aria-hidden />
          Post
        </Button>
      </div>
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <AtSign aria-hidden className="size-3" />
        People you mention get a notification with a link here.
      </span>
    </form>
  );
}

/**
 * WFL-06: a document's activity — its audit trail, approval decisions and comments, newest first —
 * with a box to comment, mention colleagues and attach files.
 */
export function DocumentActivity({ refType, refId }: { refType: DocRefType; refId: string }) {
  const { can, me } = useSession();
  const mutation = useWorkflowMutation<CommentDto>();
  const feed = useQuery({
    queryKey: activityKey(refType, refId),
    queryFn: () => api.get<DocumentActivityDto[]>(`/documents/${refType}/${refId}/activity`),
  });
  const comments = useQuery({
    queryKey: workflowKeys.list("comments", { refType, refId }),
    queryFn: () =>
      api.list<CommentDto>("/comments", {
        query: { refType, refId, sort: "-createdAt", pageSize: MAX_PAGE_SIZE },
      }),
  });
  const byId = new Map((comments.data?.data ?? []).map((comment) => [comment.id, comment]));
  const people = [
    ...new Map(
      (feed.data ?? [])
        .flatMap((entry) => (entry.by ? [entry.by] : []))
        .map((person) => [person.id, { id: person.id, name: person.name }]),
    ).values(),
  ];
  const remove = (commentId: string) =>
    mutation.mutate(
      { path: `/comments/${commentId}/remove` },
      {
        onSuccess: () => toast.success("Comment removed"),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  return (
    <div className="flex flex-col gap-4">
      <Composer refType={refType} refId={refId} people={people} />
      {can("task.manage") && refType !== "task" ? (
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link href={`/tasks/new?refType=${refType}&refId=${refId}`}>
            <ListPlus aria-hidden />
            Make a task about this
          </Link>
        </Button>
      ) : null}
      {feed.isError ? <ErrorState error={feed.error} onRetry={() => void feed.refetch()} /> : null}
      {comments.isError ? (
        <ErrorState error={comments.error} onRetry={() => void comments.refetch()} />
      ) : null}
      {feed.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : null}
      {feed.data?.length === 0 ? <EmptyState icon={MessageSquare} title="No activity yet" /> : null}
      {feed.data && feed.data.length > 0 ? (
        <ol className="flex flex-col pl-1" aria-label="Activity">
          {feed.data.map((entry) => (
            <Entry
              key={`${entry.kind}-${entry.commentId ?? ""}-${entry.at}-${entry.action ?? ""}`}
              entry={entry}
              comment={entry.commentId ? byId.get(entry.commentId) : undefined}
              mine={entry.by?.id === me?.user.id}
              onRemove={() => (entry.commentId ? remove(entry.commentId) : undefined)}
            />
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** WFL-06: the page a mention notification opens — the document's activity and a link to it. */
export function DocumentActivityPage({ refType, refId }: { refType: DocRefType; refId: string }) {
  const label = DOC_REF_TYPE_LABELS[refType];
  return (
    <>
      <PageHeader
        title={`${label} · activity`}
        breadcrumbs={[{ label: "Activity" }, { label }]}
        description="Comments, approval decisions and changes on this document."
      />
      <div className="flex max-w-3xl flex-col gap-4">
        <Link
          href={docLink(refType, refId)}
          className="inline-flex items-center gap-1 self-start text-sm underline underline-offset-2"
        >
          Open the {label.toLowerCase()}
          <ArrowUpRight aria-hidden className="size-4" />
        </Link>
        <DocumentActivity refType={refType} refId={refId} />
      </div>
    </>
  );
}
