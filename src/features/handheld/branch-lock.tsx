"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface BranchLocks {
  readonly reason: string | null;
  set(id: string, reason: string | null): void;
}

const BranchLockContext = createContext<BranchLocks | null>(null);

/**
 * Work open on a handheld screen (a count, a receipt, a pick) belongs to the branch it started
 * in. While any screen holds a lock, the branch cannot change, so nothing is recorded against the
 * wrong shop (05 §6a handheld screens).
 */
export function BranchLockProvider({ children }: { children: ReactNode }) {
  const [locks, setLocks] = useState<ReadonlyMap<string, string>>(new Map());
  const set = useCallback((id: string, reason: string | null) => {
    setLocks((current) => {
      if ((current.get(id) ?? null) === reason) return current;
      const next = new Map(current);
      if (reason === null) next.delete(id);
      else next.set(id, reason);
      return next;
    });
  }, []);
  const value = useMemo<BranchLocks>(
    () => ({ reason: locks.values().next().value ?? null, set }),
    [locks, set],
  );
  return <BranchLockContext.Provider value={value}>{children}</BranchLockContext.Provider>;
}

/**
 * Holds the branch while `reason` is set, e.g. "Finish or close the count of shelf A first."
 * Outside the handheld frame it does nothing.
 */
export function useBranchLock(reason: string | null): void {
  const id = useId();
  const set = useContext(BranchLockContext)?.set;
  useEffect(() => {
    if (!set) return;
    set(id, reason);
    return () => set(id, null);
  }, [id, reason, set]);
}

/** Why the branch cannot change now, or null when it can. */
export function useBranchLockReason(): string | null {
  return useContext(BranchLockContext)?.reason ?? null;
}
