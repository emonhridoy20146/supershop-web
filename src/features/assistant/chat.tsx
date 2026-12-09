"use client";

import type {
  AskAssistantResultDto,
  AssistantConversationDetailDto,
  AssistantStatusDto,
  AssistantTool,
} from "@supershop/shared";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, History, MessageSquarePlus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Field } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Kbd, Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { MessageView, QuestionBubble } from "./answer";
import { assistantKeys, useAsk, useAssistantStatus, useConversation } from "./api";
import {
  ASSISTANT,
  askBlock,
  conversationHref,
  CONVERSATIONS,
  questionProblem,
  questionsInThreadText,
  questionsLeftText,
  QUESTION_MAX,
  SOPS,
  type AskBlock,
} from "./model";

/** AIA-01, AIA-02 (D-226): ask the assistant about procedures, products, tasks and reports. */

export function AssistantNav() {
  const tabs: SectionTab[] = [
    {
      href: ASSISTANT,
      label: "Ask",
      icon: Sparkles,
      match: (pathname) => pathname === ASSISTANT,
    },
    { href: CONVERSATIONS, label: "Conversations", icon: History },
    { href: SOPS, label: "SOP library", icon: BookOpen },
  ];
  return <SectionTabs label="Assistant" tabs={tabs} />;
}

const EXAMPLES: readonly { readonly tool: AssistantTool; readonly question: string }[] = [
  { tool: "search_sops", question: "What are the steps for closing the till?" },
  { tool: "product_stock", question: "How many packets of miniket rice do we have here?" },
  { tool: "find_products", question: "What is the price of 1 litre soybean oil?" },
  { tool: "my_tasks", question: "Which of my tasks are due today?" },
  { tool: "run_report", question: "What were net sales by branch last week?" },
];

function StatusPanel({ status }: { status: AssistantStatusDto }) {
  const { can } = useSession();
  if (!status.available) {
    return (
      <Alert tone="warning" title="The assistant is off">
        <p>{status.reason ?? "It has not been turned on for this branch."}</p>
        {can("settings.view") ? (
          <p className="mt-1">
            The owner turns it on under{" "}
            <Link
              href="/settings/rules#rules-assistant"
              className="font-medium underline underline-offset-4"
            >
              Operating rules · Staff AI assistant
            </Link>
            .
          </p>
        ) : (
          <p className="mt-1">Ask the owner or your manager to turn it on.</p>
        )}
      </Alert>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">What it can look up for you</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {status.tools.map((tool) => (
            <li key={tool.name}>{tool.label}</li>
          ))}
        </ul>
        <p className="text-muted-foreground">{questionsLeftText(status)}.</p>
        <p className="text-muted-foreground">
          Questions and the records it reads go to Anthropic&apos;s Claude. It sees only what you
          may see. Check what it says against its sources.
        </p>
      </CardContent>
    </Card>
  );
}

function BlockNotice({ block }: { block: AskBlock }) {
  if (block.kind === "daily_limit") {
    return (
      <Alert tone="warning" title="No questions left today">
        You have asked {block.limit} questions today, the most allowed. Try again tomorrow.
      </Alert>
    );
  }
  if (block.kind === "full") {
    return (
      <Alert tone="info" title="This conversation is full">
        <Link href={ASSISTANT} className="font-medium underline underline-offset-4">
          Start a new conversation
        </Link>{" "}
        to ask more.
      </Alert>
    );
  }
  return null;
}

function AskError({ error }: { error: unknown }) {
  const rule = error instanceof ApiError ? error.rule : undefined;
  if (rule === "ASSISTANT_CONVERSATION_FULL") return <BlockNotice block={{ kind: "full" }} />;
  const busy = error instanceof ApiError && error.code === "RATE_LIMITED";
  return (
    <Alert tone="destructive" title={busy ? "Too many questions at once" : "Not answered"}>
      {errorMessage(error)}
    </Alert>
  );
}

function AskBox({
  block,
  pending,
  error,
  onAsk,
  examples,
}: {
  block: AskBlock;
  pending: boolean;
  error: unknown;
  onAsk: (question: string, done: () => void) => void;
  examples: readonly string[];
}) {
  const [question, setQuestion] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const closed = block.kind !== "ok";
  const submit = () => {
    const found = questionProblem(question);
    setProblem(found);
    if (found || pending || closed) return;
    onAsk(question.trim(), () => setQuestion(""));
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {examples.length > 0 && !closed ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Try asking</p>
          <ul className="flex flex-wrap gap-2">
            {examples.map((example) => (
              <li key={example}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto py-1.5 text-left whitespace-normal"
                  onClick={() => {
                    setQuestion(example);
                    setProblem(null);
                    box.current?.focus();
                  }}
                >
                  {example}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <BlockNotice block={block} />
      {error ? <AskError error={error} /> : null}
      <Field
        id="assistant-question"
        label="Your question"
        hint={
          <>
            Press <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd> to ask.
          </>
        }
        error={problem ?? undefined}
      >
        <Textarea
          ref={box}
          id="assistant-question"
          rows={3}
          maxLength={QUESTION_MAX}
          value={question}
          disabled={closed}
          placeholder="e.g. What do I do when a customer returns a damaged item?"
          onChange={(event) => {
            setQuestion(event.target.value);
            setProblem(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              submit();
            }
          }}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" disabled={closed || pending}>
          <Sparkles aria-hidden />
          {pending ? "Asking…" : "Ask"}
        </Button>
      </div>
    </form>
  );
}

function Thinking({ question }: { question: string }) {
  return (
    <>
      <QuestionBubble text={question} pending />
      <div role="status" className="flex flex-col gap-2 rounded-lg border bg-card p-3 sm:p-4">
        <span className="text-sm text-muted-foreground">
          The assistant is looking this up. This can take up to a minute.
        </span>
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </>
  );
}

/** The new conversation is all of its messages: show it at once on its own page. */
function detailOf(result: AskAssistantResultDto): AssistantConversationDetailDto {
  return { ...result.conversation, messages: [result.question, result.answer] };
}

function ChatBody({
  conversation,
  status,
}: {
  conversation: AssistantConversationDetailDto | null;
  status: AssistantStatusDto;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const ask = useAsk();
  const end = useRef<HTMLDivElement>(null);
  const messages = conversation?.messages ?? [];
  const own = !conversation || conversation.user.id === me.user.id;
  const block = askBlock(status, conversation);
  const asking = ask.isPending ? ask.variables.question : null;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, asking]);

  const tools = new Set(status.tools.map((tool) => tool.name));
  const examples =
    messages.length === 0 && !asking
      ? EXAMPLES.filter((example) => tools.has(example.tool)).map((example) => example.question)
      : [];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-4">
        {status.available ? null : <StatusPanel status={status} />}
        <section aria-label="Conversation" aria-live="polite" className="flex flex-col gap-4">
          {messages.map((message) => (
            <MessageView key={message.id} message={message} />
          ))}
          {asking ? <Thinking question={asking} /> : null}
          {messages.length === 0 && !asking ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              Ask how something is done in the shop, about a product&apos;s price or stock, your
              tasks, or a sales figure. Every answer lists the documents and records it used.
            </p>
          ) : null}
          <div ref={end} />
        </section>
        {own && status.available ? (
          <AskBox
            block={block}
            pending={ask.isPending}
            error={ask.isError ? ask.error : null}
            examples={examples}
            onAsk={(question, done) =>
              ask.mutate(
                conversation ? { conversationId: conversation.id, question } : { question },
                {
                  onSuccess: (result) => {
                    done();
                    if (!conversation) {
                      queryClient.setQueryData(
                        assistantKeys.conversation(result.conversation.id),
                        detailOf(result),
                      );
                      router.replace(conversationHref(result.conversation.id));
                    }
                  },
                },
              )
            }
          />
        ) : null}
        {own ? null : (
          <Alert tone="info" title={`${conversation.user.name}'s conversation`}>
            You are reviewing it. Only {conversation.user.name} can ask in it.
          </Alert>
        )}
      </div>
      <aside className="flex flex-col gap-4" aria-label="About the assistant">
        {status.available ? <StatusPanel status={status} /> : null}
        {conversation ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">This conversation</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Asked by</dt>
                <dd>{conversation.user.name}</dd>
                <dt className="text-muted-foreground">Branch</dt>
                <dd>{conversation.branch?.name ?? "No branch"}</dd>
                <dt className="text-muted-foreground">Questions</dt>
                <dd>{questionsInThreadText(conversation.questions)}</dd>
                <dt className="text-muted-foreground">Started</dt>
                <dd>{formatDateTime(conversation.createdAt)}</dd>
              </dl>
            </CardContent>
          </Card>
        ) : null}
      </aside>
    </div>
  );
}

function NewConversationButton() {
  return (
    <Button asChild variant="outline">
      <Link href={ASSISTANT}>
        <MessageSquarePlus aria-hidden />
        New conversation
      </Link>
    </Button>
  );
}

/** A new conversation: the first question creates it and moves to its own address. */
export function AssistantChat() {
  const status = useAssistantStatus();
  return (
    <>
      <PageHeader
        title="Ask the assistant"
        description="Answers from your shop's SOP documents and the records you may see, each with its sources."
      />
      {status.isPending ? <PageSkeleton rows={4} /> : null}
      {status.isError ? <ErrorState error={status.error} onRetry={() => status.refetch()} /> : null}
      {status.data ? <ChatBody conversation={null} status={status.data} /> : null}
    </>
  );
}

export function AssistantConversation({ id }: { id: string }) {
  const status = useAssistantStatus();
  const conversation = useConversation(id);
  const failed = [conversation, status].find((query) => query.isError) ?? null;
  return (
    <>
      <PageHeader
        title={conversation.data?.title ?? "Conversation"}
        breadcrumbs={[
          { label: "Assistant", href: ASSISTANT },
          { label: "Conversations", href: CONVERSATIONS },
          { label: conversation.data?.title ?? "Conversation" },
        ]}
        primaryAction={<NewConversationButton />}
      />
      {failed ? <ErrorState error={failed.error} onRetry={() => failed.refetch()} /> : null}
      {!failed && (conversation.isPending || status.isPending) ? <PageSkeleton rows={4} /> : null}
      {conversation.data && status.data ? (
        <ChatBody conversation={conversation.data} status={status.data} />
      ) : null}
    </>
  );
}
