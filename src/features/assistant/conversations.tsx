"use client";

import type { AssistantConversationDto, UserDto, UserListItemDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { History, MessageSquarePlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { assistantKeys } from "./api";
import { ASSISTANT, conversationHref, questionsInThreadText } from "./model";

/** AIA-01 (D-226): the asker's conversations; a reviewer may read anyone's. */

const USER_PICKER_SIZE = 20;

const searchUsers = async (q: string) =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "all", pageSize: USER_PICKER_SIZE, sort: "name" },
    })
  ).data;

const columns: ColumnDef<AssistantConversationDto>[] = [
  {
    id: "title",
    header: "Conversation",
    cell: ({ row }) => (
      <Link
        href={conversationHref(row.original.id)}
        className="line-clamp-2 min-w-48 font-medium underline-offset-4 hover:underline"
      >
        {row.original.title}
      </Link>
    ),
    meta: { label: "Conversation", csv: (conversation) => conversation.title },
  },
  {
    id: "user",
    header: "Asked by",
    cell: ({ row }) => row.original.user.name,
    meta: { label: "Asked by", csv: (conversation) => conversation.user.name },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch?.name ?? "No branch",
    meta: {
      label: "Branch",
      lowPriority: true,
      csv: (conversation) => conversation.branch?.name ?? "",
    },
  },
  {
    id: "questions",
    header: "Questions",
    cell: ({ row }) => (
      <span className="text-sm">{questionsInThreadText(row.original.questions)}</span>
    ),
    meta: { label: "Questions", csv: (conversation) => String(conversation.questions) },
  },
  {
    id: "updatedAt",
    header: "Last asked",
    cell: ({ row }) => (
      <time dateTime={row.original.updatedAt} className="text-sm">
        {formatDateTime(row.original.updatedAt)}
      </time>
    ),
    meta: {
      label: "Last asked",
      sortField: "updatedAt",
      csv: (conversation) => formatDateTime(conversation.updatedAt),
    },
  },
  {
    id: "createdAt",
    header: "Started",
    cell: ({ row }) => (
      <time dateTime={row.original.createdAt} className="text-sm">
        {formatDateTime(row.original.createdAt)}
      </time>
    ),
    meta: {
      label: "Started",
      sortField: "createdAt",
      lowPriority: true,
      csv: (conversation) => formatDateTime(conversation.createdAt),
    },
  },
];

function StaffFilter({
  value,
  onChange,
}: {
  value: { id: string; name: string } | null;
  onChange: (user: { id: string; name: string } | null) => void;
}) {
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-64">
      <Label htmlFor="assistant-review-user">Staff member</Label>
      <EntityPicker<{ id: string; name: string }>
        id="assistant-review-user"
        value={value}
        onChange={onChange}
        search={searchUsers}
        getKey={(user) => user.id}
        renderOption={(user) => user.name}
        renderValue={(user) => user.name}
        placeholder="Your own conversations"
        queryKey={["users", "picker"]}
      />
    </div>
  );
}

export function AssistantConversations() {
  const router = useRouter();
  const { can, me } = useSession();
  const review = can("assistant.review");
  const findStaff = can("user.view");
  const [reviewed, setReviewed] = useState<{ id: string; name: string } | null>(null);
  const screen = useListScreen<AssistantConversationDto>({
    screen: "assistant.conversations",
    path: "/assistant/conversations",
    queryKey: (query) => assistantKeys.conversations(query),
    sort: "-updatedAt",
    filters: { userId: "" },
  });
  const { state, update } = screen;
  const userId = state.filters.userId ?? "";
  const someoneElse = userId !== "" && userId !== me.user.id;
  // After a reload only the id is in the address: load the name for the picker.
  const named = useQuery({
    queryKey: ["users", "one", userId],
    queryFn: () => api.get<UserDto>(`/users/${userId}`),
    enabled: findStaff && someoneElse && reviewed?.id !== userId,
  });
  const shown = reviewed?.id === userId ? reviewed : (named.data ?? null);
  const ask = (
    <Button asChild>
      <Link href={ASSISTANT}>
        <MessageSquarePlus aria-hidden />
        New conversation
      </Link>
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Conversations"
        description={
          review
            ? "Your questions to the assistant and its answers. You may also read another staff member's, to check what it told them."
            : "Your questions to the assistant and its answers, newest first."
        }
        primaryAction={ask}
      />
      {review && !findStaff ? (
        <p className="mb-4 text-sm text-muted-foreground">
          Choosing another staff member needs the “View users” permission as well.
        </p>
      ) : null}
      {review && findStaff ? (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <StaffFilter
            value={someoneElse ? shown : null}
            onChange={(user) => {
              setReviewed(user);
              update({ userId: user?.id ?? "" });
            }}
          />
        </div>
      ) : null}
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(conversation) => conversation.id}
        onOpen={(conversation) => router.push(conversationHref(conversation.id))}
        caption="Conversations with the assistant"
        exportName="assistant-conversations"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search conversation titles",
            }}
            filters={[]}
            activeCount={screen.activeCount}
            onClear={() => {
              setReviewed(null);
              screen.clearFilters();
            }}
            extra={screen.savedViews}
          />
        }
        renderCard={(conversation) => (
          <div className="flex flex-col gap-1">
            <span className="line-clamp-2 font-medium">{conversation.title}</span>
            <span className="text-sm text-muted-foreground">
              {conversation.user.name} · {conversation.branch?.name ?? "No branch"}
            </span>
            <span className="text-sm text-muted-foreground">
              {questionsInThreadText(conversation.questions)} · last asked{" "}
              {formatDateTime(conversation.updatedAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={History}
            title={screen.filtered ? "No conversations match" : "No conversations yet"}
            description={
              screen.filtered
                ? "Try another staff member, or clear the search."
                : "Ask the assistant a question; the conversation is kept here."
            }
            action={screen.filtered ? undefined : ask}
          />
        }
      />
    </>
  );
}
