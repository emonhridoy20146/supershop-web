"use client";

import {
  can as hasAll,
  canAny as hasAny,
  type MeBranchDto,
  type MeDto,
  type Permission,
} from "@supershop/shared";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ErrorState } from "@/components/states";
import { onUnauthenticated, setActiveBranchId } from "@/lib/api";
import { useMe } from "./api";
import { AUTHENTICATOR_SETUP_PATH, PORTALS, portalOf } from "./portals";

export interface Session {
  readonly me: MeDto;
  readonly permissions: ReadonlySet<string>;
  /** All of the permissions. Hiding UI is convenience; the API enforces (05 §13). */
  can(...permissions: Permission[]): boolean;
  canAny(...permissions: Permission[]): boolean;
  readonly activeBranch: MeBranchDto | null;
  setActiveBranch(branchId: string): void;
}

const SessionContext = createContext<Session | null>(null);

function branchKey(userId: string): string {
  return `supershop.branch.${userId}`;
}

function rememberedBranch(me: MeDto): MeBranchDto | null {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(branchKey(me.user.id));
  } catch {
    saved = null;
  }
  return me.branches.find((branch) => branch.id === saved) ?? me.branches[0] ?? null;
}

/**
 * Loads the signed-in user once for the authenticated app, sends people back to sign-in when the
 * session ends, enforces a pending password change, and tracks the branch being worked in.
 */
export function SessionProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const me = useMe();
  const [branchId, setBranchId] = useState<string | null>(null);

  useEffect(
    () =>
      onUnauthenticated(() => {
        queryClient.clear();
        router.replace(`/login?reason=expired&next=${encodeURIComponent(pathname)}`);
      }),
    [pathname, queryClient, router],
  );

  // Customers sign in to the storefront, suppliers and investors to their portals (D-124, D-222);
  // the back office and the POS are not theirs.
  const userType = me.data?.user.type;
  const portal = portalOf(userType);
  useEffect(() => {
    if (userType === "customer") router.replace("/my-account");
    else if (portal) router.replace(PORTALS[portal].home);
  }, [userType, portal, router]);

  // AUTH-09 then OPS-10: a temporary password is changed first, then the authenticator set up;
  // until then the session can do nothing else.
  const setupPending = me.data?.user.type === "staff" && me.data.user.totpEnrolmentRequired;
  useEffect(() => {
    if (me.data?.user.type !== "staff") return;
    if (me.data.user.mustChangePassword) {
      router.replace(`/change-password?next=${encodeURIComponent(pathname)}`);
    } else if (me.data.user.totpEnrolmentRequired) {
      router.replace(`${AUTHENTICATOR_SETUP_PATH}?next=${encodeURIComponent(pathname)}`);
    }
  }, [me.data, pathname, router]);

  const activeBranch = useMemo(() => {
    if (!me.data) return null;
    return me.data.branches.find((branch) => branch.id === branchId) ?? rememberedBranch(me.data);
  }, [branchId, me.data]);

  // Set during render, not in an effect: children's effects run before this component's, so
  // their first requests would otherwise go out without the branch header (and the API answers
  // "Choose a branch first"). The setter only stores an id, so repeating it is harmless.
  setActiveBranchId(activeBranch?.id ?? null);

  const setActiveBranch = useCallback(
    (id: string) => {
      if (!me.data) return;
      try {
        window.localStorage.setItem(branchKey(me.data.user.id), id);
      } catch {
        // Not remembered across visits; still applies now.
      }
      setActiveBranchId(id);
      setBranchId(id);
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
    },
    [me.data, queryClient],
  );

  const session = useMemo<Session | null>(() => {
    if (!me.data) return null;
    const permissions = new Set(me.data.permissions);
    return {
      me: me.data,
      permissions,
      can: (...required) => hasAll(permissions, ...required),
      canAny: (...required) => hasAny(permissions, ...required),
      activeBranch,
      setActiveBranch,
    };
  }, [activeBranch, me.data, setActiveBranch]);

  if (me.isError && !session) {
    return (
      <div className="grid min-h-dvh place-content-center p-4">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  if (
    !session ||
    session.me.user.mustChangePassword ||
    setupPending ||
    userType === "customer" ||
    portal !== null
  )
    return fallback;
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

/** The staff session where there is one; null on a portal (suppliers, investors). */
export function useOptionalSession(): Session | null {
  return useContext(SessionContext);
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession() must be used inside <SessionProvider>");
  return session;
}
