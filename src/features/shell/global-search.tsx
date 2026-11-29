"use client";

import type {
  BranchDto,
  Permission,
  RoleListItemDto,
  TerminalDto,
  UserListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { MonitorSmartphone, ShieldCheck, Store, UserRound, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useDebouncedValue } from "@/lib/use-debounced-value";

interface Hit {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly href: string;
}

interface Source {
  readonly key: string;
  readonly heading: string;
  readonly icon: LucideIcon;
  readonly permission: Permission;
  readonly fetch: (q: string) => Promise<Hit[]>;
}

/**
 * Global search across the records of every module the user may read (05 §6a). Each module adds
 * its source here when its list endpoint exists; the API filters by permission and branch.
 */
const SOURCES: readonly Source[] = [
  {
    key: "users",
    heading: "People",
    icon: UserRound,
    permission: "user.view",
    fetch: async (q) =>
      (
        await api.list<UserListItemDto>("/users", { query: { q, pageSize: 5, status: "all" } })
      ).data.map((user) => ({
        id: user.id,
        title: user.name,
        detail: [
          user.username,
          user.phone ? formatPhone(user.phone) : null,
          user.roles.map((role) => role.name).join(", "),
        ]
          .filter(Boolean)
          .join(" · "),
        href: `/settings/users/${user.id}`,
      })),
  },
  {
    key: "branches",
    heading: "Branches",
    icon: Store,
    permission: "branch.view",
    fetch: async (q) =>
      (
        await api.list<BranchDto>("/branches", { query: { q, pageSize: 5, status: "all" } })
      ).data.map((branch) => ({
        id: branch.id,
        title: branch.name,
        detail: branch.code,
        href: `/settings/branches/${branch.id}`,
      })),
  },
  {
    key: "terminals",
    heading: "Terminals",
    icon: MonitorSmartphone,
    permission: "terminal.view",
    fetch: async (q) =>
      (
        await api.list<TerminalDto>("/terminals", { query: { q, pageSize: 5, status: "all" } })
      ).data.map((terminal) => ({
        id: terminal.id,
        title: `${terminal.name} (${terminal.code})`,
        detail: `${terminal.branch.code} · ${terminal.type === "desktop" ? "Desktop POS" : "Web POS"}`,
        href: `/settings/terminals?q=${encodeURIComponent(terminal.code)}`,
      })),
  },
  {
    key: "roles",
    heading: "Roles",
    icon: ShieldCheck,
    permission: "role.view",
    fetch: async (q) =>
      (
        await api.list<RoleListItemDto>("/roles", { query: { q, pageSize: 5, status: "all" } })
      ).data.map((role) => ({
        id: role.id,
        title: role.name,
        detail: `${role.userCount} user${role.userCount === 1 ? "" : "s"}`,
        href: `/settings/roles/${role.id}`,
      })),
  },
];

export function GlobalSearchResults({
  query,
  onNavigate,
}: {
  query: string;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const { can } = useSession();
  const q = useDebouncedValue(query.trim(), 250);
  const sources = SOURCES.filter((source) => can(source.permission));
  const results = useQuery({
    queryKey: queryKeys.search(q),
    enabled: q.length >= 2 && sources.length > 0,
    staleTime: 15_000,
    queryFn: async () =>
      Promise.all(
        sources.map(async (source) => ({
          source,
          hits: await source.fetch(q).catch(() => [] as Hit[]),
        })),
      ),
  });

  if (q.length < 2 || sources.length === 0) return null;
  if (results.isPending) {
    return (
      <div className="flex flex-col gap-2 p-2" aria-label="Searching">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-2/3" />
      </div>
    );
  }
  return (
    <>
      {(results.data ?? [])
        .filter((group) => group.hits.length > 0)
        .map(({ source, hits }) => (
          <CommandGroup key={source.key} heading={source.heading}>
            {hits.map((hit) => (
              <CommandItem
                key={hit.id}
                value={`${source.key}:${hit.id}`}
                onSelect={() => {
                  onNavigate();
                  router.push(hit.href);
                }}
              >
                <source.icon aria-hidden />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{hit.title}</span>
                  <span className="truncate text-xs text-muted-foreground">{hit.detail}</span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
    </>
  );
}
